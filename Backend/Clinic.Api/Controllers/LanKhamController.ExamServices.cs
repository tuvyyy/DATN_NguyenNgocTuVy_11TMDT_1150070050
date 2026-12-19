using Clinic.Api.Models;
using Clinic.Api.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Controllers;

public partial class LanKhamController
{
    public sealed record ExamServiceRequest(long[] IdDichVus);

    [HttpGet("{id:long}/dich-vu-kham")]
    public async Task<IActionResult> GetExamServices(long id, [FromServices] PricingService pricing)
    {
        var denied = await EnsureExamServiceDoctorAsync("xem");
        if (denied != null) return denied;

        var visit = await _db.LanKhams.AsNoTracking()
            .Include(x => x.IdHoSoNavigation).Include(x => x.IdPhongNavigation)
            .SingleOrDefaultAsync(x => x.Id == id);
        if (visit == null) return NotFound();
        denied = await EnsureCanTouchVisit(visit);
        if (denied != null) return denied;

        var orderedServices = await _db.LanKhamDichVus.AsNoTracking()
            .Where(x => x.IdLanKham == id && x.TrangThaiThucHien != "DA_HUY" && x.TrangThaiThucHien != "HUY" &&
                x.TrangThaiThucHien != "canceled")
            .OrderBy(x => x.Id)
            .Select(x => new { id = x.IdDichVu, ten = x.IdDichVuNavigation!.Ten, x.DonGia })
            .ToListAsync();
        var invoice = await _db.HoaDons.AsNoTracking()
            .Where(x => x.IdLanKham == id && x.LoaiHoaDon == "KHAM" && x.TrangThai != "HUY" && x.TrangThai != "DA_HUY")
            .OrderByDescending(x => x.Id)
            .Select(x => new { x.Id, x.MaHd, x.TrangThai, x.TongTien })
            .FirstOrDefaultAsync();
        var canSelect = orderedServices.Count == 0 && invoice == null && visit.IdBacSi == GetCurrentUserId() &&
            CanSelectExamServices(visit) && await HasKhamBenhPermissionAsync(GetCurrentUserId()!.Value, "them");
        var catalog = new List<object>();
        if (canSelect)
        {
            var paymentObject = ReadMetaString(visit.IdHoSoNavigation?.GhiChu, "paymentObject");
            var services = await _db.DichVus.AsNoTracking()
                .Where(x => x.IdPhong == visit.IdPhong && x.HoatDong == true)
                .OrderBy(x => x.Ten)
                .ToListAsync();
            foreach (var service in services)
            {
                var donGia = await pricing.GetCurrentPriceAsync(service.Id, visit.IdPhong, paymentObject);
                catalog.Add(new { service.Id, service.Ma, service.Ten, donGia });
            }
        }

        return Ok(new { tenPhong = visit.IdPhongNavigation?.TenPhong, canSelect, orderedServices, invoice, catalog });
    }

    [HttpPost("{id:long}/dich-vu-kham")]
    public async Task<IActionResult> SelectExamServices(long id, ExamServiceRequest request, [FromServices] PricingService pricing)
    {
        var denied = await EnsureExamServiceDoctorAsync("them");
        if (denied != null) return denied;
        if (request.IdDichVus is not { Length: > 0 } || request.IdDichVus.Any(x => x <= 0))
            return BadRequest(new { message = "Vui lòng chọn dịch vụ khám." });
        var serviceIds = request.IdDichVus.Distinct().ToArray();

        await using var tx = await _db.Database.BeginTransactionAsync();
        var visit = await _db.LanKhams
            .FromSqlInterpolated($"SELECT * FROM dbo.lan_kham WITH (UPDLOCK, ROWLOCK) WHERE id = {id}")
            .Include(x => x.IdHoSoNavigation).Include(x => x.IdPhongNavigation)
            .SingleOrDefaultAsync();
        if (visit == null) return NotFound();
        if (visit.IdBacSi != GetCurrentUserId()) return Forbid();
        if (visit.IdBenhNhan == null || visit.IdBenhNhan != visit.IdHoSoNavigation?.IdBenhNhan)
            return Conflict(new { message = "Lượt khám và hồ sơ phải thuộc cùng một bệnh nhân." });

        var code = $"HDKHAM-LK-{visit.Id}";
        var billed = await _db.HoaDons.Include(x => x.ChiTietHoaDons)
            .Where(x => x.IdLanKham == id && x.LoaiHoaDon == "KHAM")
            .OrderByDescending(x => x.Id).FirstOrDefaultAsync();
        // A reopened visit may need a new invoice. Never reuse a cancelled document or its code.
        if (billed?.TrangThai is "HUY" or "DA_HUY")
        {
            code = $"HDKHAM-R{billed.Id}";
            billed = null;
        }
        if (billed != null)
        {
            var billedIds = billed.ChiTietHoaDons.Select(x => x.IdThamChieu ?? 0).ToHashSet();
            if (billed.IdLanKham == id && billedIds.SetEquals(serviceIds) && billed.TrangThai is not ("HUY" or "DA_HUY"))
                return Ok(BuildExamInvoiceResult(billed, alreadyCreated: true));
            return Conflict(new { message = "Lượt khám đã có hóa đơn. Vui lòng kiểm tra dịch vụ đã lưu." });
        }
        if (!CanSelectExamServices(visit))
            return Conflict(new { message = "Dịch vụ chỉ được chọn trong lượt khám đang xử lý tại phòng hoạt động." });
        if (await _db.LanKhamDichVus.AnyAsync(x => x.IdLanKham == id && x.TrangThaiThucHien != "DA_HUY" &&
                x.TrangThaiThucHien != "HUY" && x.TrangThaiThucHien != "canceled") ||
            await _db.HoaDons.AnyAsync(x => x.IdLanKham == id && (x.LoaiHoaDon == "KHAM" ||
                x.LoaiHoaDon == "DANG_KY_DICH_VU") && x.TrangThai != "HUY" && x.TrangThai != "DA_HUY"))
            return Conflict(new { message = "Lượt khám đã có dịch vụ hoặc hóa đơn khám." });

        var services = await _db.DichVus.AsNoTracking()
            .Where(x => serviceIds.Contains(x.Id) && x.HoatDong == true && x.IdPhong == visit.IdPhong)
            .ToListAsync();
        if (services.Count != serviceIds.Length)
            return BadRequest(new { message = "Dịch vụ phải thuộc phòng của lượt khám và đang hoạt động." });

        var paymentObject = ReadMetaString(visit.IdHoSoNavigation?.GhiChu, "paymentObject");
        var invoice = new HoaDon
        {
            MaHd = code,
            IdLanKham = id,
            IdBenhNhan = visit.IdBenhNhan,
            LoaiHoaDon = "KHAM",
            TrangThai = "CHO_THANH_TOAN",
            NgayTao = pricing.LocalNow
        };
        foreach (var service in services)
        {
            var price = await pricing.GetCurrentPriceAsync(service.Id, visit.IdPhong, paymentObject);
            if (!price.HasValue)
                return BadRequest(new { message = $"Dịch vụ {service.Ten} chưa có giá hiệu lực." });

            _db.LanKhamDichVus.Add(new LanKhamDichVu
            {
                IdLanKham = id, IdDichVu = service.Id, SoLuong = 1, DonGia = price.Value,
                TrangThaiThucHien = TrangThai.ChoThucHien, GhiChu = $"HDKHAM:{code}"
            });
            invoice.ChiTietHoaDons.Add(new ChiTietHoaDon
            {
                LoaiThamChieu = "PHONG_KHAM", IdThamChieu = service.Id, MoTa = service.Ten,
                SoLuong = 1, DonGia = price.Value, ThanhTien = price.Value
            });
        }

        invoice.TongTienTruoc = invoice.TongTien = invoice.ChiTietHoaDons.Sum(x => x.ThanhTien);
        _db.HoaDons.Add(invoice);
        await _db.SaveChangesAsync();
        await _audit.WriteAsync(id, "CREATE_EXAM_SERVICE_ORDER", "HOA_DON", invoice.Id,
            duLieuSau: new { invoice.MaHd, invoice.TongTien, serviceIds, visit.IdPhong });
        await tx.CommitAsync();
        return Ok(BuildExamInvoiceResult(invoice, alreadyCreated: false));
    }

    private static object BuildExamInvoiceResult(HoaDon invoice, bool alreadyCreated) => new
    {
        invoice.Id, invoice.MaHd, invoice.TongTien, invoice.TrangThai, alreadyCreated,
        orderedServices = invoice.ChiTietHoaDons.Select(line => new
        {
            id = line.IdThamChieu, ten = line.MoTa, line.DonGia
        })
    };

    private async Task<IActionResult?> EnsureExamServiceDoctorAsync(string action)
    {
        var denied = await EnsureKhamBenhPermissionAsync(action);
        if (denied != null) return denied;
        var actorId = GetCurrentUserId();
        var isDoctor = await _db.NguoiDungVaiTros.AsNoTracking().AnyAsync(x => x.IdNguoiDung == actorId &&
            (x.IdVaiTroNavigation!.Ten == "BAC_SI" || x.IdVaiTroNavigation.Ten == "BAC_SI_LIEN_KHOA" ||
             x.IdVaiTroNavigation.Ten == "TRUONG_KHOA"));
        return isDoctor ? null : Forbid();
    }

    private bool CanSelectExamServices(LanKham visit) =>
        (Normalize(visit.TrangThai) is TrangThai.DangKham or TrangThai.ChoThucHien) &&
        !_hoSoTrangThai.IsCancelled(visit.IdHoSoNavigation?.TrangThai) &&
        !_hoSoTrangThai.IsClosedOrCompleted(visit.IdHoSoNavigation?.TrangThai) &&
        visit.IdPhongNavigation?.HoatDong == true;
}
