using System.Security.Claims;
using Clinic.Api.Data;
using Clinic.Api.Models;
using Clinic.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Controllers.PDF;

[ApiController, Authorize, RequireFeature("KHAM_BENH"), Route("api/ct-review")]
public sealed class CtReviewController(DACNDbContext db, IConfiguration config) : ControllerBase
{
    long Actor => long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub"),out var id)?id:0;

    internal static IQueryable<NguoiDung> Doctors(DACNDbContext context,IConfiguration cfg)
    {
        var ids=(cfg["Clinic:CtReviewerIds"]??"").Split(',').Select(s=>long.TryParse(s,out var id)?id:0).Where(id=>id>0).ToArray();
        return context.NguoiDungs.Where(d=>ids.Contains(d.Id) && d.HoatDong==true &&
            d.NguoiDungVaiTros.Any(r=>r.IdVaiTroNavigation!.Ten=="BAC_SI"));
    }
    internal static async Task<bool> Eligible(DACNDbContext context,IConfiguration cfg,long id) =>
        await Doctors(context,cfg).AnyAsync(d=>d.Id==id) &&
        await FeaturePermissionFilter.HasPermissionAsync(context,id,"KHAM_BENH","PATCH");

    internal static bool Ready(ChiDinhDvkt cd,DvktKetQua q) => q.MauKetQua=="CT" && q.LanChup>0 &&
        cd.BacSiChiDinhId.HasValue && cd.CreatedAt.HasValue && q.BacSiDocId.HasValue && q.NguoiNhapId.HasValue &&
        q.BacSiDocId!=q.NguoiNhapId && q.BacSiDocId!=cd.IdNguoiThucHien && q.NhapLuc.HasValue &&
        new[]{cd.ChanDoanChiDinh,cd.GhiChu,q.KetQuaText,q.KetLuanCt,q.DanDoCt}.All(s=>!string.IsNullOrWhiteSpace(s));

    IQueryable<DvktKetQua> Assigned() => db.DvktKetQuas.Where(q=>q.BacSiDocId==Actor && q.MauKetQua=="CT" &&
        q.TrangThai=="approved" && q.XacNhanLuc==null && q.IdChiDinhDvktNavigation.TrangThai=="done");

    [HttpGet]
    public async Task<IActionResult> Queue()
    {
        if(!await Eligible(db,config,Actor))return Ok(Array.Empty<object>());
        return Ok(await Assigned().Select(q=>new {
            id=q.IdChiDinhDvkt, q.NhapLuc, q.LanChup,q.DiUngCt,q.KetQuaText,q.KetLuanCt,q.DanDoCt,
            q.IdChiDinhDvktNavigation.ChanDoanChiDinh,q.IdChiDinhDvktNavigation.GhiChu,
            q.IdChiDinhDvktNavigation.IdDvktNavigation.TenDvkt,
            q.IdChiDinhDvktNavigation.IdLanKhamNavigation.IdBenhNhanNavigation!.HoTen,
            q.IdChiDinhDvktNavigation.IdLanKhamNavigation.IdBenhNhanNavigation!.MaBn
        }).ToListAsync());
    }

    public record Confirmation(DateTime NhapLuc);
    [HttpPatch("{id:long}")]
    public async Task<IActionResult> Confirm(long id,Confirmation dto)
    {
        if(!await Eligible(db,config,Actor))return Forbid();
        var q=await Assigned().Include(x=>x.IdChiDinhDvktNavigation).ThenInclude(x=>x.IdDvktNavigation)
            .SingleOrDefaultAsync(x=>x.IdChiDinhDvkt==id);
        if(q==null)return Forbid();
        var cd=q.IdChiDinhDvktNavigation;
        if(!Ready(cd,q) || FormRules.Template(cd.IdDvktNavigation)!="CT" || dto.NhapLuc!=q.NhapLuc)
            return Conflict(new{message="Hồ sơ chưa đủ hoặc nội dung đã thay đổi. Hãy tải lại."});
        if(!await DACN.Controllers.ThucHienDVKTController.Paid(db,id))return StatusCode(402);
        q.XacNhanLuc=ClinicClock.Now;
        try { await db.SaveChangesAsync(); }
        catch(DbUpdateConcurrencyException){return Conflict();}
        return Ok(new {q.XacNhanLuc});
    }
}
