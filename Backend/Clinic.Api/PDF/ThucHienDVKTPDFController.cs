using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Clinic.Api.Data;
using Clinic.Api.Models;
using Clinic.Api.Services;
using System.Security.Claims;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;
using static Clinic.Api.Services.ClinicalForms;

namespace Clinic.Api.Controllers.PDF
{
    [ApiController]
    [Authorize]
    [Route("api/pdf/dvkt")]
    public class ThucHienDVKTPDFController : ControllerBase
    {
        private readonly DACNDbContext _db;
        public ThucHienDVKTPDFController(DACNDbContext db, IWebHostEnvironment environment)
        {
            _db = db;
            QuestPDF.Settings.License = LicenseType.Community;
        }

        // ============================================================================
        // EXPORT PDF KẾT QUẢ DVKT
        // ============================================================================
        [HttpGet("{idChiDinh}")]
        public async Task<IActionResult> Export(long idChiDinh, [FromQuery] bool download = false)
        {
            var rawId = User.FindFirstValue("sub") ?? User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("nameid");
            if (!long.TryParse(rawId, out var actorId)) return Unauthorized();
            if (!await _db.NguoiDungs.AnyAsync(x => x.Id == actorId && x.HoatDong != false)) return Forbid();

            var order = await _db.ChiDinhDvkts.AsNoTracking().Where(x => x.Id == idChiDinh)
                .Select(x => new { x.IdNguoiThucHien, x.TrangThai, x.IdLanKhamNavigation.IdBacSi, x.IdLanKhamNavigation.IdPhong })
                .SingleOrDefaultAsync();
            if (order == null) return NotFound();

            var administrative = await _db.NguoiDungVaiTros.AnyAsync(x => x.IdNguoiDung == actorId &&
                (x.IdVaiTroNavigation!.Ten == "ADMIN" || x.IdVaiTroNavigation.Ten == "QUAN_TRI"));
            var technician = order.IdNguoiThucHien == actorId &&
                await FeaturePermissionFilter.HasPermissionAsync(_db, actorId, "DVKT", "EXPORT");
            var doctor =
                await FeaturePermissionFilter.HasPermissionAsync(_db, actorId, "KHAM_BENH", "EXPORT") &&
                (order.IdBacSi == actorId || (order.IdBacSi == null && order.IdPhong.HasValue &&
                    await _db.BacSiPhongs.AnyAsync(x => x.IdBacSi == actorId && x.IdPhong == order.IdPhong)));
            var reviewer = await FeaturePermissionFilter.HasPermissionAsync(_db, actorId, "KHAM_BENH", "EXPORT") &&
                await CtReviewController.Eligible(_db, HttpContext.RequestServices.GetRequiredService<IConfiguration>(), actorId)
                && await _db.DvktKetQuas.AnyAsync(q=>q.IdChiDinhDvkt==idChiDinh && q.BacSiDocId==actorId && (q.TrangThai=="approved" || q.TrangThai=="sent"));
            if (!administrative && !technician && !doctor && !reviewer) return Forbid();

            Response.Headers.CacheControl = "private, no-store";
            var result = await RenderAsync(idChiDinh);
            if (!download && result is FileContentResult pdf) pdf.FileDownloadName = null;
            return result;
        }

        internal async Task<IActionResult> RenderAsync(long idChiDinh, bool releasing=false)
        {
            var cd=await _db.ChiDinhDvkts.AsNoTracking()
                .Include(x=>x.IdLanKhamNavigation).ThenInclude(v=>v.IdBenhNhanNavigation)
                .Include(x=>x.IdLanKhamNavigation).ThenInclude(v=>v.IdHoSoNavigation)
                .Include(x=>x.IdLanKhamNavigation).ThenInclude(v=>v.IdPhongNavigation)
                .Include(x=>x.IdDvktNavigation).SingleOrDefaultAsync(x=>x.Id==idChiDinh);
            if(cd==null)return NotFound();
            var dv=cd.IdDvktNavigation;
            var kind=FormRules.Template(dv);
            if(kind==null)return UnprocessableEntity(new {message="Chưa cấu hình loại dịch vụ cho mẫu kết quả."});
            var q=await _db.DvktKetQuas.AsNoTracking().Where(x=>x.IdChiDinhDvkt==cd.Id).OrderByDescending(x=>x.Id).FirstOrDefaultAsync();
            if(q==null)return BadRequest(new {message="Chưa có kết quả."});
            if(q.MauKetQua!=null && q.MauKetQua!=kind)return Conflict(new {message="Phân loại đã thay đổi, cần đối chiếu lại kết quả."});
            var v=cd.IdLanKhamNavigation;
            var p=v.IdBenhNhanNavigation;
            if(p==null || v.IdHoSoNavigation?.IdBenhNhan!=p.Id)return Conflict(new {message="Cần đối chiếu người bệnh và hồ sơ."});
            var ids=new[]{cd.BacSiChiDinhId,cd.IdNguoiThucHien,q.NguoiNhapId,q.BacSiDocId}.OfType<long>().ToArray();
            var names=await _db.NguoiDungs.Where(x=>ids.Contains(x.Id)).ToDictionaryAsync(x=>x.Id,x=>x.HoTen);
            string? Name(long? id)=>id.HasValue?names.GetValueOrDefault(id.Value):null;
            var ct=kind=="CT";
            var complete=!ct || CtReviewController.Ready(cd,q) && q.XacNhanLuc.HasValue && Name(q.BacSiDocId)!=null && Name(cd.BacSiChiDinhId)!=null;
            if(releasing && !complete)return Conflict(new {message="Thiếu thông tin chụp hoặc xác nhận của bác sĩ chuyên khoa."});
            var final=complete && (releasing || cd.TrangThai=="sent" && q.TrangThai=="sent" && q.MauKetQua==kind);
            var rows=await (from a in _db.DvktChiTieus
                join b in _db.DvktKetQuaChiTiets on a.Id equals b.IdChiTieu
                where b.IdKetQua==q.Id && a.IdDvkt==dv.Id orderby a.ThuTu
                select new {a.TenChiTieu,a.DonVi,a.GioiHanThap,a.GioiHanCao,b.GiaTri,b.DanhGia}).ToListAsync();
            var form=new ClinicalForms(HttpContext.RequestServices.GetRequiredService<IConfiguration>());
            var title=ct?"PHIẾU CHỤP CẮT LỚP VI TÍNH":kind=="XN"?"KẾT QUẢ XÉT NGHIỆM":"PHIẾU KẾT QUẢ CHẨN ĐOÁN HÌNH ẢNH";
            var pdf=form.Render(title,$"Số phiếu {cd.Id}",c=>{
                Patient(c,p,v);
                Section(c,"Chỉ định");
                Field(c,"Khoa",v.IdPhongNavigation?.KhoaPhong);
                Field(c,"Dịch vụ kỹ thuật",dv.TenDvkt);
                if(ct)Field(c,"Lần chụp",q.LanChup);
                Field(c,"Chẩn đoán khi chỉ định",cd.ChanDoanChiDinh);
                Field(c,"Yêu cầu kiểm tra",cd.GhiChu);
                if(ct)Field(c,"Thông tin dị ứng",q.DiUngCt);
                Sign(c,"Bác sĩ điều trị chỉ định",Name(cd.BacSiChiDinhId),cd.CreatedAt);
                Section(c,"Kết quả");
                if(kind=="XN" && rows.Count>0)c.Item().Table(t=>{
                    t.ColumnsDefinition(d=>{d.RelativeColumn(2);d.RelativeColumn();d.RelativeColumn();d.RelativeColumn(1.4f);d.RelativeColumn(1.2f);});
                    t.Header(h=>{foreach(var x in new[]{"Chỉ tiêu","Kết quả","Đơn vị","Tham chiếu","Đánh giá"})Cell(h.Cell(),x,true);});
                    foreach(var x in rows){
                        Cell(t.Cell(),x.TenChiTieu);Cell(t.Cell(),x.GiaTri);Cell(t.Cell(),x.DonVi);
                        Cell(t.Cell(),$"{x.GioiHanThap} – {x.GioiHanCao}");Cell(t.Cell(),x.DanhGia);
                    }
                });
                Field(c,ct?"Mô tả":"Nội dung",q.KetQuaText,rows.Count>0);
                if(ct){Field(c,"Kết luận",q.KetLuanCt);Field(c,"Lời dặn của bác sĩ chuyên khoa",q.DanDoCt);}
                Field(c,"Người thực hiện",Name(cd.IdNguoiThucHien));
                Field(c,"Người nhập",Name(q.NguoiNhapId));
                Field(c,"Thời gian nhập",q.NhapLuc?.ToString("HH:mm dd/MM/yyyy"));
                if(ct)Sign(c,"Bác sĩ chuyên khoa xác nhận",q.XacNhanLuc.HasValue?Name(q.BacSiDocId):null,q.XacNhanLuc,q.BacSiDocId);
                else Sign(c,"Người thực hiện",Name(cd.IdNguoiThucHien),cd.HoanThanhLuc);
            },final?null:"Chưa đủ thông tin xác nhận và gửi kết quả");
            return File(pdf,"application/pdf",$"KetQua_{cd.Id}.pdf");
        }
    }
}
