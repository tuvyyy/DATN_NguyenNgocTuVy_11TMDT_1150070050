using Clinic.Api.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Clinic.Api.Data;
using Clinic.Api.Models;
using Clinic.Api.Dtos;

namespace DACN.Controllers
{
    [ApiController]
    [Route("api/sinhhieu")]
    public class SinhHieuController : ControllerBase
    {
        private readonly DACNDbContext _db;

        public SinhHieuController(DACNDbContext db)
        {
            _db = db;
        }

        private async Task<bool> InScope(LanKham visit, string operation)
        {
            var actor = User.ActorId();
            if (actor <= 0) return false;
            if (User.IsAdministrator()) return true;
            if (await FeaturePermissionFilter.HasPermissionAsync(_db, actor, "KHAM_BENH", operation))
            {
                if (visit.IdBacSi == actor || (visit.IdBacSi == null && visit.IdPhong != null &&
                    await _db.BacSiPhongs.AnyAsync(x => x.IdBacSi == actor && x.IdPhong == visit.IdPhong))
                    || User.IsInRole("TRUONG_KHOA") || User.IsInRole("BAC_SI_LIEN_KHOA")) return true;
            }
            if (!await FeaturePermissionFilter.HasPermissionAsync(_db, actor, "TIEP_DON", operation)) return false;
            var area = visit.IdHoSoNavigation?.IdKhuTiepDon;
            var assigned = _db.NguoiDungKhus.Where(x => x.IdNguoiDung == actor && x.HoatDong == true);
            return area.HasValue && (!await assigned.AnyAsync() || await assigned.AnyAsync(x => x.IdKhuTiepDon == area));
        }

        // =========================================================
        // 1️⃣ LẤY SINH HIỆU MỚI NHẤT CHO 1 LẦN KHÁM
        // =========================================================
        [HttpGet("lankham/{idLanKham}")]
        public async Task<IActionResult> GetByLanKham(long idLanKham)
        {
            var visit = await _db.LanKhams.AsNoTracking().Include(x => x.IdHoSoNavigation)
                .SingleOrDefaultAsync(x => x.Id == idLanKham);
            if (visit == null || !await InScope(visit, "GET")) return Forbid();
            var latest = await _db.SinhHieus
                .Where(x => x.IdLanKham == idLanKham)
                .OrderByDescending(x => x.ThoiGianDo)
                .FirstOrDefaultAsync();

            return Ok(new { data = latest });
        }


        // =========================================================
        // 2️⃣ TẠO MỚI SINH HIỆU + GÁN VÀO LẦN KHÁM
        // =========================================================
        [HttpPost]
        public async Task<IActionResult> Create([FromBody] SinhHieuDtos dto)
        {
            if (dto == null)
                return BadRequest(new { message = "Dữ liệu không hợp lệ" });

            var lanKham = await _db.LanKhams.Include(x => x.IdHoSoNavigation)
                .SingleOrDefaultAsync(x => x.Id == dto.IdLanKham);
            if (lanKham == null || !await InScope(lanKham, "POST")) return Forbid();
            if (lanKham.TrangThai is "DA_KHAM" or "DA_HUY" or "CHO_THANH_TOAN" or "DA_THANH_TOAN" or "DA_DONG" or "DONG")
                return Conflict(new { message = "Lượt khám đã khóa." });

            // Tạo bản ghi sinh hiệu
            var sh = new SinhHieu
            {
                IdLanKham = dto.IdLanKham,
                NhietDo = dto.NhietDo,
                HuyetApTamThu = dto.HuyetApTamThu,
                HuyetApTamTruong = dto.HuyetApTamTruong,
                NhipTim = dto.NhipTim,
                NhipTho = dto.NhipTho,
                SpO2 = dto.SpO2,
                CanNang = dto.CanNang,
                ChieuCao = dto.ChieuCao,
                ThoiGianDo = ClinicClock.Now
            };

            await using var tx = await _db.Database.BeginTransactionAsync();
            await _db.SinhHieus.AddAsync(sh);
            await _db.SaveChangesAsync();

            // Gán vào LanKham
            lanKham.IdSinhHieu = sh.Id;
            await _db.SaveChangesAsync();

            await tx.CommitAsync();
            return Ok(new { message = "Đã lưu sinh hiệu", data = sh });
        }
    }
}
