using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Clinic.Api.Data;
using Clinic.Api.Services;

[ApiController]
[RequireFeature("KHAM_BENH")]
    [Route("api/[controller]")]
public class ThuocController : ControllerBase
{
    private readonly DACNDbContext _db;
    public ThuocController(DACNDbContext db)
    {
        _db = db;
    }

    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        var list = await _db.Thuocs
            .Include(x => x.IdNhomNavigation)
            .Where(x => x.HoatDong == true)
            .OrderBy(x => x.Ten)
            .Select(x => new
            {
                x.Id,
                x.Ma,
                x.Ten,
                x.HamLuong,
                x.HoatChat,
                x.HanSuDung,
                LoaiThuoc = MedicineCategory.ForDisplay(x.LoaiThuoc, x.IdNhomNavigation != null ? x.IdNhomNavigation.Ten : null),
                x.DonVi,
                x.DonGia,
                x.SoLuongTon,
                TenNhom = x.IdNhomNavigation != null ? x.IdNhomNavigation.Ten : null
            })
            .ToListAsync();

        return Ok(list);
    }
}
