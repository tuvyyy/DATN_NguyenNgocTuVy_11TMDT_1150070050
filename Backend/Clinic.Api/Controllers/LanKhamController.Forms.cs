using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Clinic.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using static Clinic.Api.Services.ClinicalForms;

namespace Clinic.Api.Controllers;

public partial class LanKhamController
{
    private Task<LanKham?> FormVisit(long id)=>_db.LanKhams.AsNoTracking()
        .Include(x=>x.IdHoSoNavigation).Include(x=>x.IdBenhNhanNavigation)
        .Include(x=>x.IdBacSiNavigation).Include(x=>x.IdBenhNavigation)
        .SingleOrDefaultAsync(x=>x.Id==id);

    private Task<GiayHenKhamLai?> Appointment(LanKham v)=>_db.GiayHenKhamLais.AsNoTracking()
        .Where(x=>x.IdLanKham==v.Id && x.IdBenhNhan==v.IdBenhNhan && x.IdBacSi==v.IdBacSi && x.DaKy)
        .OrderByDescending(x=>x.Id).FirstOrDefaultAsync();

    private static string Time(DateTime? d)=>d?.ToString(d.Value.TimeOfDay==TimeSpan.Zero?"dd/MM/yyyy":"HH:mm · dd/MM/yyyy")??"Chưa ghi nhận";

    [HttpGet("{id}/giay-hen-kham-lai/pdf"),Authorize]
    public Task<IActionResult> ReprintAppointment(long id)=>FollowUpPdf(id,null);

    [HttpPost("{id}/giay-hen-kham-lai/pdf"),Authorize]
    public Task<IActionResult> PreviewAppointment(long id,GiayHenKhamLaiDto dto)=>FollowUpPdf(id,new(){
        NgayHen=dto.NgayHen,PhongHen=dto.PhongHen,LyDoHen=dto.LyDoHen,LoiDan=dto.LoiDan
    });

    private async Task<IActionResult> FollowUpPdf(long id,GiayKetLuanKhamDto? dto)
    {
        var v=await FormVisit(id);
        if(v==null)return NotFound();
        if(!await FormRules.CanPrint(_db,User,v))return Forbid();
        if(v.IdBenhNhanNavigation==null || v.IdHoSoNavigation?.IdBenhNhan!=v.IdBenhNhan)return Conflict();
        var a=await Appointment(v);
        if(a==null && (dto==null || FormRules.Concluded(v)))return NotFound(new{message="Không có phiếu hẹn đã lưu cho lượt này."});
        var form=new ClinicalForms(HttpContext.RequestServices.GetRequiredService<IConfiguration>());
        var data=form.Render("PHIẾU HẸN KHÁM LẠI",a==null?"Xem trước":$"Số phiếu {a.Id}",c=>{
            Patient(c,v.IdBenhNhanNavigation,v);
            Section(c,"Lịch hẹn tự chi trả");
            Field(c,"Ngày khám",Time(v.ThoiGianBatDau));
            Field(c,"Ngày hẹn",Time(a==null?dto?.NgayHen:a.NgayHen));
            Field(c,"Nơi tái khám",a==null?dto?.PhongHen:a.PhongHen);
            Field(c,"Lý do hẹn",a==null?dto?.LyDoHen:a.LyDoHen);
            Field(c,"Lời dặn",a==null?dto?.LoiDan:a.LoiDan);
            Sign(c,"Người lập phiếu",a==null?null:v.IdBacSiNavigation?.HoTen,a?.SignedAt ?? a?.CreatedAt,a?.IdBacSi);
        },a==null || !FormRules.Concluded(v)?"Chưa lưu kết luận":form.MissingClinic?"Thiếu cấu hình cơ sở":null);
        Response.Headers.CacheControl="private, no-store";
        return File(data,"application/pdf",$"HenKhamLai-{id}.pdf");
    }

    [HttpGet("{id}/tom-tat-kham/pdf"),Authorize]
    public async Task<IActionResult> SummaryPdf(long id)
    {
        var v=await FormVisit(id);
        if(v==null)return NotFound();
        if(!await FormRules.CanPrint(_db,User,v))return Forbid();
        if(v.IdBenhNhanNavigation==null || v.IdHoSoNavigation?.IdBenhNhan!=v.IdBenhNhan)return Conflict();
        var a=await Appointment(v);
        var vital=await FormRules.Vital(_db,v);
        var orders=await _db.ChiDinhDvkts.AsNoTracking().Include(x=>x.IdDvktNavigation).Include(x=>x.DvktKetQuas)
            .Where(x=>x.IdLanKham==id && !new[]{"huy","da_huy","cancelled","canceled"}.Contains(x.TrangThai)).OrderBy(x=>x.Id).ToListAsync();
        var prescriptions=await _db.DonThuocs.AsNoTracking().Include(x=>x.ChiTietDonThuocs).ThenInclude(x=>x.IdThuocNavigation)
            .Where(x=>x.IdLanKham==id && x.IdBenhNhan==v.IdBenhNhan && x.IdBacSi==v.IdBacSi).ToListAsync();
        var form=new ClinicalForms(HttpContext.RequestServices.GetRequiredService<IConfiguration>());
        var data=form.Render("PHIẾU TÓM TẮT KHÁM BỆNH",$"Nội bộ · Lượt {id}",c=>{
            Patient(c,v.IdBenhNhanNavigation,v);
            Section(c,"Khám bệnh");
            Field(c,"Thời điểm khám",Time(v.ThoiGianBatDau));
            Field(c,"Bác sĩ khám",v.IdBacSiNavigation?.HoTen);
            Field(c,"Lý do khám",v.LyDo,true);
            var vitals=new List<string>();
            void Add(string key,object? value,string unit){if(value!=null)vitals.Add($"{key} {value} {unit}");}
            if(vital!=null){
                Add("Nhiệt độ",vital.NhietDo,"°C");
                if(vital.HuyetApTamThu.HasValue && vital.HuyetApTamTruong.HasValue)Add("Huyết áp",$"{vital.HuyetApTamThu}/{vital.HuyetApTamTruong}","mmHg");
                Add("Nhịp tim",vital.NhipTim,"lần/phút");Add("Nhịp thở",vital.NhipTho,"lần/phút");
                Add("SpO₂",vital.SpO2,"%");Add("Cân nặng",vital.CanNang,"kg");Add("Chiều cao",vital.ChieuCao,"cm");
            }
            Field(c,"Sinh hiệu",string.Join("  •  ",vitals));
            Field(c,"Chẩn đoán",FormRules.Diagnosis(v));
            Field(c,"Bệnh kèm theo",v.BenhKemTheo,true);
            if(orders.Count>0)Section(c,"Cận lâm sàng");
            foreach(var o in orders){
                var q=o.DvktKetQuas.OrderByDescending(x=>x.Id).FirstOrDefault();
                var type=FormRules.Template(o.IdDvktNavigation);
                Field(c,"Dịch vụ kỹ thuật",o.IdDvktNavigation.TenDvkt);
                if(type!=null && q?.TrangThai=="sent" && o.TrangThai=="sent" && (q.MauKetQua==null || q.MauKetQua==type) &&
                    (type!="CT" || q.XacNhanLuc!=null && PDF.CtReviewController.Ready(o,q)))
                    Field(c,"Kết quả",type=="CT"?q.KetLuanCt:q.KetQuaText);
                else Field(c,"Kết quả","Chưa có kết quả đã xác nhận");
            }
            Section(c,"Hướng xử trí");
            Field(c,"Kết quả khám",v.KetQuaKham,true);
            Field(c,"Xử trí",v.HuongXuTri);
            foreach(var d in prescriptions){
                foreach(var r in d.ChiTietDonThuocs.OrderBy(x=>x.Id))
                    Field(c,"Thuốc",FormRules.DrugName(r)+" · "+FormRules.Quantity(r.SoLuong)+" "+r.DonVi+" · "+FormRules.Usage(r));
                Field(c,"Lời dặn",d.GhiChu,true);
            }
            if(a!=null)Field(c,"Hẹn khám lại",$"{Time(a.NgayHen)} · {a.PhongHen}");
            Sign(c,"Bác sĩ khám bệnh",v.IdBacSiNavigation?.HoTen,v.ThoiGianKetThuc);
        },!FormRules.Concluded(v)?"Chưa kết luận":form.MissingClinic?"Thiếu cấu hình cơ sở":null);
        Response.Headers.CacheControl="private, no-store";
        return File(data,"application/pdf",$"TomTatKham-{id}.pdf");
    }
}
