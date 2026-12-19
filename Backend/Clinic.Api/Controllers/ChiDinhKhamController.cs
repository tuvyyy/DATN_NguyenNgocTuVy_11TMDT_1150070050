using Clinic.Api.Data;
using Clinic.Api.Dtos;
using Clinic.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/chidinh")]
public class ChiDinhKhamController : ControllerBase
{
    private readonly DACNDbContext _db;
    private readonly PricingService _pricing;

    public ChiDinhKhamController(
        DACNDbContext db,
        PricingService pricing)
    {
        _db = db;
        _pricing = pricing;
    }

    /// <summary>
    /// Láº¥y danh sĂ¡ch phĂ²ng khĂ¡m Ä‘ang hoáº¡t Ä‘á»™ng kĂ¨m dá»‹ch vá»¥ & giĂ¡ hiá»‡n hĂ nh (náº¿u cĂ³).
    /// </summary>
    [HttpGet("clinics/prices")]
    public async Task<IActionResult> GetClinicsWithCurrentPrice()
    {
        var query =
            from p in _db.PhongKhams
            where p.HoatDong == true
            join dv in _db.DichVus on p.Id equals dv.IdPhong
            where dv.HoatDong == true
            select new { p.Id, p.TenPhong, IdDichVu = dv.Id, dv.Ten };

        var baseList = await query.ToListAsync();
        var result = new List<ClinicWithPriceDto>();

        foreach (var item in baseList)
        {
            var price = await _pricing.GetCurrentPriceAsync(item.IdDichVu, item.Id);
            if (price.HasValue)
            {
                result.Add(new ClinicWithPriceDto
                {
                    IdPhong = item.Id,
                    TenPhong = item.TenPhong,
                    IdDichVu = item.IdDichVu,
                    TenDichVu = item.Ten,
                    DonGia = price.Value
                });
            }
        }
        return Ok(result);
    }

    [HttpPost]
    public IActionResult RejectReceptionServiceOrder() =>
        StatusCode(403, new { message = "Tiếp đón chỉ chọn phòng khám. Bác sĩ chọn dịch vụ từ lượt khám." });
}
