using Clinic.Api.Data;
using Clinic.Api.Models;
using Clinic.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuestPDF.Fluent;
using static Clinic.Api.Services.ClinicalForms;

namespace Clinic.Api.Controllers.PDF;

[ApiController,Authorize,RequireFeature("KHAM_BENH"),Route("api/pdf/donthuoc")]
public class DonThuocPDFController(DACNDbContext db,IConfiguration config):ControllerBase
{
    // Backwards compatible visit link. A prescription belongs to exactly one prescriber.
    [HttpGet("tong-hop/{idLanKham}")]
    public async Task<IActionResult> ByVisit(long idLanKham,[FromQuery] bool draft=false)
    {
        var ids=await db.DonThuocs.Where(x=>x.IdLanKham==idLanKham).Select(x=>x.Id).Take(2).ToArrayAsync();
        if(ids.Length==0)return NotFound(new {message="Lượt này chưa có đơn thuốc."});
        if(ids.Length>1)return Conflict(new {message="Hãy chọn từng đơn thuốc để in."});
        return await Export(ids[0],draft);
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> Export(long id,[FromQuery] bool draft=false)
    {
        var d=await db.DonThuocs.AsNoTracking()
            .Include(x=>x.IdLanKhamNavigation).ThenInclude(v=>v!.IdBenhNavigation)
            .Include(x=>x.IdLanKhamNavigation).ThenInclude(v=>v!.IdHoSoNavigation)
            .Include(x=>x.IdBenhNhanNavigation).Include(x=>x.IdBacSiNavigation)
            .Include(x=>x.ChiTietDonThuocs).ThenInclude(x=>x.IdThuocNavigation).ThenInclude(x=>x!.IdNhomNavigation)
            .SingleOrDefaultAsync(x=>x.Id==id);
        if(d==null)return NotFound();
        var v=d.IdLanKhamNavigation;
        var p=d.IdBenhNhanNavigation;
        if(v==null || p==null || p.Id!=v.IdBenhNhan || v.IdHoSoNavigation?.IdBenhNhan!=p.Id || v.IdBacSi!=d.IdBacSi)
            return Conflict(new {message="Cần đối chiếu hồ sơ, người bệnh và người kê."});
        if(!await FormRules.CanPrint(db,User,v))return Forbid();
        var rows=d.ChiTietDonThuocs.OrderBy(x=>x.Id).ToArray();
        if(rows.Any(r=>FormRules.Restricted(r.IdThuocNavigation)))
            return UnprocessableEntity(new{message="Không dùng đơn thông thường cho thuốc kiểm soát đặc biệt."});
        var form=new ClinicalForms(config);
        var (errors,diagnosis,months,phone)=form.CheckPrescription(d,rows);
        if(!draft && errors.Count>0)return UnprocessableEntity(new {message=string.Join(", ",errors),canPreview=true});
        var label=FormRules.ValidCode(d.MaDonIn)?$"Mã đơn thuốc {d.MaDonIn}":$"Mã đơn nội bộ DEMO-{d.Id}";
        var data=form.Render("ĐƠN THUỐC",label,c=>{
            Patient(c,p,v,true);
            if(months is >=0 and <72){
                Field(c,"Tuổi",$"{months} tháng");
                Field(c,"Cân nặng",d.CanNangKe.HasValue?$"{d.CanNangKe} kg":null);
                Field(c,"Người đưa trẻ đến khám",d.NguoiDuaTre);
            }
            Field(c,"Mã số bảo hiểm y tế",d.MaBaoHiem,true);
            Field(c,"Chẩn đoán",diagnosis);
            Field(c,"Bệnh kèm theo",v.BenhKemTheo,true);
            Section(c,"Thuốc điều trị");
            c.Item().Table(t=>{
                t.ColumnsDefinition(cols=>{cols.ConstantColumn(28);cols.RelativeColumn();cols.ConstantColumn(61);cols.ConstantColumn(56);});
                t.Header(h=>{foreach(var k in new[]{"STT","Tên thuốc, hàm lượng và cách dùng","Đơn vị","Số lượng"})Cell(h.Cell(),k,true);});
                int i=0;
                foreach(var r in rows){
                    Cell(t.Cell(),(++i).ToString());
                    Cell(t.Cell(),FormRules.DrugName(r)+"\n"+FormRules.Usage(r));
                    Cell(t.Cell(),r.DonVi);Cell(t.Cell(),FormRules.Quantity(r.SoLuong));
                }
            });
            Field(c,"Lời dặn",d.GhiChu);
            Field(c,"Số điện thoại liên hệ",phone);
            c.Item().Text("Khám bệnh lại xin mang theo đơn này.").Italic();
            Sign(c,"Bác sĩ kê đơn",d.IdBacSiNavigation?.HoTen,d.NgayKe);
        },draft?errors.Count>0?string.Join(", ",errors):"Xem trước":null);
        Response.Headers.CacheControl="private, no-store";
        return File(data,"application/pdf",$"DonThuoc-{id}.pdf");
    }
}
