using Clinic.Api.Models;
using Clinic.Api.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Controllers;

public partial class TiepDonV2Controller
{
    public sealed record ExamRoomRequest(int IdPhong);

    [HttpGet("encounters/{id:long}/exam-room")]
    public async Task<IActionResult> GetExamRoom(long id, [FromServices] PricingService pricing)
    {
        var denied = await EnsurePermissionAsync("xem");
        if (denied != null) return denied;

        var encounter = await _db.HoSoBenhAns.AsNoTracking()
            .Include(x => x.IdBenhNhanNavigation)
            .Include(x => x.IdKhuTiepDonNavigation)
            .Include(x => x.IdQuayTiepDonNavigation)
            .SingleOrDefaultAsync(x => x.Id == id);
        if (encounter == null)
            return NotFound(new { message = "Không tìm thấy hồ sơ tiếp đón." });
        if (encounter.IdKhuTiepDon is int areaId && !await IsUserAllowedInAreaAsync(GetCurrentUserId()!.Value, areaId))
            return Forbid();

        var assignedRooms = await _db.LanKhams.AsNoTracking()
            .Where(x => x.IdHoSo == id && x.IdPhong != null && x.TrangThai != "DA_HUY" && x.TrangThai != "HUY")
            .OrderBy(x => x.Id)
            .Select(x => new { idLanKham = x.Id, idPhong = x.IdPhong, tenPhong = x.IdPhongNavigation!.TenPhong })
            .ToListAsync();
        var rooms = await _db.PhongKhams.AsNoTracking()
            .Where(x => x.HoatDong == true && x.IdKhuTiepDon == encounter.IdKhuTiepDon &&
                x.IdKhuTiepDonNavigation != null && x.IdKhuTiepDonNavigation.HoatDong == true)
            .OrderBy(x => x.TenPhong)
            .ThenBy(x => x.Id)
            .Select(x => new
            {
                idPhong = x.Id,
                x.MaPhong,
                x.TenPhong,
                x.KhoaPhong,
                soLuotCho = x.LanKhams.Count(visit => visit.TrangThai == "CHO_KHAM" &&
                    visit.IdHoSoNavigation != null && visit.IdHoSoNavigation.TrangThai != "HUY" &&
                    visit.IdHoSoNavigation.TrangThai != "DA_HUY")
            })
            .ToListAsync();

        var meta = DeserializeEncounterMeta(encounter.GhiChu);
        var pricesByRoom = await pricing.GetCurrentPricesForRoomsAsync(
            rooms.Select(room => room.idPhong).ToArray(), meta.DoiTuongThanhToan);
        return Ok(new
        {
            encounter.MaHs,
            maBn = encounter.IdBenhNhanNavigation?.MaBn,
            hoTen = encounter.IdBenhNhanNavigation?.HoTen,
            gioiTinh = encounter.IdBenhNhanNavigation?.GioiTinh,
            ngaySinh = encounter.IdBenhNhanNavigation?.NgaySinh,
            soDienThoai = encounter.IdBenhNhanNavigation?.SoDienThoai,
            maKhu = encounter.IdKhuTiepDonNavigation?.MaKhu,
            tenKhu = encounter.IdKhuTiepDonNavigation?.TenKhu,
            tenQuay = encounter.IdQuayTiepDonNavigation?.TenQuay,
            meta.NguonTiepNhan,
            meta.LoaiKham,
            meta.MucUuTien,
            trangThai = _status.NormalizeStatus(encounter.TrangThai),
            canAssignRoom = assignedRooms.Count == 0 && CanAssignExamRoom(encounter.TrangThai) &&
                await HasPermissionAsync(GetCurrentUserId()!.Value, "them"),
            assignedRooms,
            rooms = rooms.Select(room => new
            {
                room.idPhong,
                room.MaPhong,
                room.TenPhong,
                room.KhoaPhong,
                room.soLuotCho,
                dichVuKham = pricesByRoom.GetValueOrDefault(room.idPhong) ?? Array.Empty<PricingService.RoomServicePrice>()
            })
        });
    }

    [HttpPost("encounters/{id:long}/exam-room")]
    public async Task<IActionResult> AssignExamRoom(long id, ExamRoomRequest request)
    {
        var denied = await EnsurePermissionAsync("them");
        if (denied != null) return denied;
        var actorId = GetCurrentUserId()!.Value;

        await using var tx = await _db.Database.BeginTransactionAsync();
        var encounter = await _db.HoSoBenhAns
            .FromSqlInterpolated($"SELECT * FROM dbo.ho_so_benh_an WITH (UPDLOCK, ROWLOCK) WHERE id = {id}")
            .SingleOrDefaultAsync();
        if (encounter == null)
            return NotFound(new { message = "Không tìm thấy hồ sơ tiếp đón." });
        if (encounter.IdKhuTiepDon is not int areaId)
            return BadRequest(new { message = "Hồ sơ chưa có khu tiếp đón." });
        if (!await IsUserAllowedInAreaAsync(actorId, areaId))
            return Forbid();

        var visits = await _db.LanKhams
            .Where(x => x.IdHoSo == id && x.TrangThai != "DA_HUY" && x.TrangThai != "HUY")
            .OrderByDescending(x => x.Id)
            .ToListAsync();
        var assigned = visits.FirstOrDefault(x => x.IdPhong.HasValue);
        if (assigned != null)
        {
            if (assigned.IdPhong == request.IdPhong && !_status.IsCancelled(encounter.TrangThai))
                return Ok(new { idLanKham = assigned.Id, idPhong = assigned.IdPhong, alreadyAssigned = true });

            return Conflict(new { message = "Hồ sơ đã có phòng khám. Vui lòng kiểm tra lượt đã chuyển." });
        }
        if (!CanAssignExamRoom(encounter.TrangThai))
            return Conflict(new { message = "Trạng thái hồ sơ hiện tại chưa cho phép chuyển phòng khám." });

        var room = await _db.PhongKhams.AsNoTracking()
            .SingleOrDefaultAsync(x => x.Id == request.IdPhong && x.HoatDong == true && x.IdKhuTiepDon == areaId &&
                x.IdKhuTiepDonNavigation != null && x.IdKhuTiepDonNavigation.HoatDong == true);
        if (room == null)
            return BadRequest(new { message = "Vui lòng chọn phòng khám đang hoạt động trong khu tiếp đón của hồ sơ." });

        var visit = visits.FirstOrDefault();
        if (visits.Count != 1 || visit?.TrangThai != "TIEP_DON" || !visit.IdBenhNhan.HasValue || visit.IdBenhNhan != encounter.IdBenhNhan)
            return Conflict(new { message = "Hồ sơ cần có một lượt tiếp đón hợp lệ trước khi chọn phòng." });

        var oldOrders = await _db.HoaDons.Where(x => x.IdLanKham == visit.Id &&
            x.LoaiHoaDon == "DANG_KY_DICH_VU" && x.TrangThai != "HUY" && x.TrangThai != "DA_HUY").ToListAsync();
        if (oldOrders.Any(x => x.TrangThai != "NHAP"))
            return Conflict(new { message = "Hồ sơ đã có phiếu dịch vụ. Vui lòng xử lý phiếu hiện có trước khi chuyển phòng." });

        var now = ClinicClock.Now;
        foreach (var draft in oldOrders)
            draft.TrangThai = "HUY";

        var transition = _status.ApplyTransition(encounter, HoSoTrangThaiService.ChoKham, actorId,
            "QUEUE_ROOM_ASSIGNED", $"Chuyển đến {room.TenPhong}.",
            new { idLanKham = visit.Id, idPhong = room.Id, tenPhong = room.TenPhong });
        if (!transition.Success)
            return Conflict(new { message = transition.ErrorMessage });

        visit.IdPhong = room.Id;
        visit.TrangThai = "CHO_KHAM";
        visit.UpdatedAt = now;
        visit.IdBacSi = null;
        await _db.SaveChangesAsync();
        await tx.CommitAsync();

        return Ok(new { idLanKham = visit.Id, idPhong = room.Id, room.TenPhong, alreadyAssigned = false });
    }

    private bool CanAssignExamRoom(string? status) =>
        _status.NormalizeStatus(status) is HoSoTrangThaiService.DaTiepDon or HoSoTrangThaiService.ChoDichVu
            or HoSoTrangThaiService.DichVuNhap or HoSoTrangThaiService.DaNhanKhuMoi or HoSoTrangThaiService.HuyChuyenKhu;
}
