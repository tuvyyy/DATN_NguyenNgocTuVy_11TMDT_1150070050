using System.Globalization;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Clinic.Api.Data;
using Clinic.Api.Models;
using Microsoft.EntityFrameworkCore;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace Clinic.Api.Services;

public static class FormRules
{
    /// <summary>Loại giấy của phiếu khám bệnh: bác sĩ ký trước kết luận, không phải giấy kết luận.</summary>
    public const string InitialExamPaper="PHIEU_KHAM";
    public static bool Concluded(LanKham v)=>v.TrangThai is "DA_KHAM" or "DA_DONG" or "DONG" or "DA_THANH_TOAN" && v.ThoiGianKetThuc.HasValue;
    public static async Task<bool> CanPrint(DACNDbContext db,System.Security.Claims.ClaimsPrincipal user,LanKham visit)
    {
        if(!long.TryParse(user.FindFirst("sub")?.Value??user.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value??user.FindFirst("nameid")?.Value,out var id)
            || !await db.NguoiDungs.AnyAsync(d=>d.Id==id && d.HoatDong!=false))return false;
        return await db.NguoiDungVaiTros.AnyAsync(r=>r.IdNguoiDung==id && (r.IdVaiTroNavigation!.Ten=="ADMIN" || r.IdVaiTroNavigation.Ten=="QUAN_TRI")) ||
            visit.IdBacSi==id && await FeaturePermissionFilter.HasPermissionAsync(db,id,"KHAM_BENH","EXPORT");
    }
    public static string? Template(Dvkt? service)
    {
        var code = service?.MaDvkt?.Trim().ToUpperInvariant();
        if (string.IsNullOrEmpty(code)) return null;
        if (code.StartsWith("CDHA-CT-")) return "CT";
        if (code is "XN" || code.StartsWith("XN-")) return "XN";
        if (code.StartsWith("CDHA-")) return "CDHA";
        return null;
    }

    public static string Sex(string? raw) => raw?.Trim().ToUpperInvariant() switch
    {
        "NỮ" or "NU" or "F" or "FEMALE" => "Nữ",
        "NAM" or "M" or "MALE" => "Nam",
        _ => "Chưa xác định"
    };
    public static int Months(DateOnly birth, DateOnly date)
    {
        var n = (date.Year - birth.Year) * 12 + date.Month - birth.Month;
        return n - (birth.AddMonths(n) > date ? 1 : 0);
    }
    public static string Quantity(int? n) => n is > 0 ? n.Value.ToString("D2") : "Chưa ghi";
    public static string? NewCode(string? facility) =>
        facility != null && Regex.IsMatch(facility, @"\A[a-zA-Z0-9]{5}\z")
        ? facility + RandomNumberGenerator.GetString("abcdefghijklmnopqrstuvwxyz0123456789", 7) + "-C" : null;
    public static bool ValidCode(string? code) => code != null && Regex.IsMatch(code, @"\A[A-Za-z0-9]{5}[a-z0-9]{7}-C\z");
    public static string Address(BenhNhan p) => string.Join(", ", new[] { p.DiaChiDuong, p.DiaChiXa, p.DiaChiHuyen, p.DiaChiTinh }
        .Where(s => !string.IsNullOrWhiteSpace(s)));
    public static bool Exempt(BenhNhan p) => (p.QuocTich?.Trim().ToUpperInvariant() is "VIỆT NAM" or "VIET NAM" or "VN" or "VNM")
        && Regex.IsMatch(p.Cccd?.Trim() ?? "", @"\A[0-9]{12}\z");
    public static string Diagnosis(LanKham v)
    {
        var text = v.ChanDoanCuoi?.Trim();
        var disease = v.IdBenhNavigation;
        if (disease == null) return text ?? "";
        var code = disease.Ma;
        if (string.IsNullOrEmpty(text)) return $"{code} · {disease.Ten}";
        if (string.IsNullOrWhiteSpace(code) || text.Contains(code, StringComparison.OrdinalIgnoreCase)) return text;
        return $"{text}  (Mã đã ghi nhận {code} · {disease.Ten})";
    }
    public static bool Restricted(Thuoc? t)
    {
        var key = new string($"{t?.LoaiThuoc} {t?.IdNhomNavigation?.Ten}".Normalize(System.Text.NormalizationForm.FormD)
            .Where(c => CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark).ToArray()).ToUpperInvariant().Replace('Đ','D');
        return new[]{"NGHIEN","HUONG THAN","TAM THAN","TIEN CHAT","KIEM SOAT","THUOC DOC"}.Any(key.Contains);
    }
    public static string DrugName(ChiTietDonThuoc row)
    {
        var t = row.IdThuocNavigation;
        var active=row.HoatChatKe??t?.HoatChat;
        var strength=row.HamLuongKe??t?.HamLuong;
        var name=(row.TenThuocKe??t?.Ten)?.Trim()??"";
        if(!string.IsNullOrWhiteSpace(strength) && name.EndsWith(" "+strength,StringComparison.OrdinalIgnoreCase))
            name=name[..^(strength.Length+1)].TrimEnd();
        if(row.LoaiTen=="INN" && !string.IsNullOrWhiteSpace(active))
            name=string.Equals(active,name,StringComparison.OrdinalIgnoreCase)?active:$"{active} ({name})";
        return $"{name} {strength}".Trim();
    }
    public static int[] Doses(ChiTietDonThuoc r) => [r.Sang??0,r.Trua??0,r.Chieu??0,r.Toi??0,r.Khuya??0];
    public static bool Complete(ChiTietDonThuoc r)
    {
        var t = r.IdThuocNavigation;
        return t != null && !Restricted(t) && !string.IsNullOrWhiteSpace(r.HamLuongKe??t.HamLuong)
            && (r.LoaiTen is "MULTI" or "BIO" || r.LoaiTen == "INN" && !string.IsNullOrWhiteSpace(r.HoatChatKe??t.HoatChat))
            && !string.IsNullOrWhiteSpace(r.DonVi) && !string.IsNullOrWhiteSpace(r.DuongDung)
            && r.SoLuong > 0 && r.SoNgayUong is > 0 and <= 30 && Doses(r).All(x=>x>=0) && Doses(r).Any(x=>x>0)
            && Doses(r).Sum(n=>(long)n)*r.SoNgayUong==r.SoLuong;
    }
    public static string Usage(ChiTietDonThuoc r)
    {
        if(string.IsNullOrEmpty(r.LoaiTen))
            return $"Dữ liệu gốc (chưa xác minh) · Sáng {r.Sang}, trưa {r.Trua}, chiều {r.Chieu}, tối {r.Toi}, khuya {r.Khuya} · Số ngày {r.SoNgayUong} · {r.GhiChu}";
        string[] times = ["Sáng","Trưa","Chiều","Tối","Khuya"];
        var parts = Doses(r).Select((n,i)=>n>0 ? $"{times[i]} {n} {r.DonVi}" : null).Where(x=>x!=null).ToArray();
        return string.Join(" · ", new[] { r.DuongDung, string.Join(", ",parts), parts.Length>0 ? $"{parts.Length} lần/ngày" : null,
            r.SoNgayUong>0 ? $"{r.SoNgayUong} ngày" : null, r.GhiChu }.Where(x=>!string.IsNullOrWhiteSpace(x)));
    }
    public static Task<SinhHieu?> Vital(DACNDbContext db,LanKham visit) => db.SinhHieus.AsNoTracking()
        .Where(x => x.IdLanKham == visit.Id || (x.Id == visit.IdSinhHieu && visit.IdHoSo.HasValue &&
            x.IdLanKhamNavigation.IdPhong == null && x.IdLanKhamNavigation.IdHoSo == visit.IdHoSo && x.IdLanKhamNavigation.IdBenhNhan == visit.IdBenhNhan))
        .OrderByDescending(x=>x.IdLanKham==visit.Id).ThenByDescending(x=>x.ThoiGianDo).ThenByDescending(x=>x.Id).FirstOrDefaultAsync();
}

internal sealed class ClinicalForms(IConfiguration cfg)
{
    private static readonly object RenderLock=new();
    const string Ink="#14344D", Accent="#00665F", Muted="#455E72";
    public bool MissingClinic => new[]{"Name","Address","Phone"}.Any(k=>string.IsNullOrWhiteSpace(cfg["Clinic:"+k]));
    internal (List<string> Errors,string Diagnosis,int? Months,string? Phone) CheckPrescription(DonThuoc d,ChiTietDonThuoc[] rows)
    {
        var form=this;
        var v=d.IdLanKhamNavigation;
        var p=d.IdBenhNhanNavigation;
        if(v==null || p==null || p.Id!=v.IdBenhNhan || v.IdHoSoNavigation?.IdBenhNhan!=p.Id || v.IdBacSi!=d.IdBacSi)
            return (["Cần đối chiếu hồ sơ, người bệnh và người kê."],"",null,null);
        var errors=new List<string>();
        var diagnosis=FormRules.Diagnosis(v);
        if(!FormRules.Concluded(v))errors.Add("chưa kết luận lượt khám");
        if(form.MissingClinic)errors.Add("thiếu cấu hình cơ sở");
        if(!d.NgayKe.HasValue || d.IdBacSiNavigation==null || string.IsNullOrWhiteSpace(diagnosis))errors.Add("thiếu ngày kê, người kê hoặc chẩn đoán");
        if(!FormRules.Exempt(p) && (!p.NgaySinh.HasValue || FormRules.Sex(p.GioiTinh)=="Chưa xác định" || FormRules.Address(p)==""))
            errors.Add("thiếu ngày sinh, giới tính hoặc nơi cư trú");
        int? months=p.NgaySinh.HasValue && d.NgayKe.HasValue ? FormRules.Months(p.NgaySinh.Value,DateOnly.FromDateTime(d.NgayKe.Value)):null;
        if(months<0)errors.Add("ngày sinh sau ngày kê");
        if(months is >=0 and <72 && (!(d.CanNangKe>0) || string.IsNullOrWhiteSpace(d.NguoiDuaTre)))errors.Add("thiếu cân nặng hoặc người đưa trẻ");
        var phone=string.IsNullOrWhiteSpace(d.LienHeKe)?p.SoDienThoai:d.LienHeKe;
        if(string.IsNullOrWhiteSpace(phone)||string.IsNullOrWhiteSpace(d.GhiChu))errors.Add("thiếu số liên hệ hoặc lời dặn");
        if(rows.Length==0 || rows.Any(r=>!FormRules.Complete(r)))errors.Add("cần người kê bổ sung tên, hàm lượng, đường dùng, số lượng và liều có cấu trúc");
        return (errors,diagnosis,months,phone);
    }

    public byte[] Render(string title,string number,Action<ColumnDescriptor> body, string? draft=null)
    {
        QuestPDF.Settings.License=LicenseType.Community;
        // Concurrent subsetting of the same font can corrupt the PDF Unicode map.
        lock(RenderLock) return Document.Create(doc=>doc.Page(page=>{
            page.Size(PageSizes.A4);
            page.MarginHorizontal(39);
            page.MarginVertical(32);
            page.DefaultTextStyle(x=>x.FontFamily("Arial").FontSize(10.5f).FontColor(Ink).LineHeight(1.23f));
            page.Header().Column(c=>{
                c.Item().Background("#FCEBE8").Padding(6).AlignCenter().Text("DỮ LIỆU MÔ PHỎNG – KHÔNG DÙNG ĐỂ KHÁM CHỮA BỆNH").Bold().FontColor("#922928").FontSize(10);
                c.Item().PaddingTop(10).Row(r=>{
                    r.RelativeItem().Text(cfg["Clinic:Name"] ?? "Chưa cấu hình tên cơ sở").Bold().FontSize(12);
                    r.AutoItem().Text(number).Bold().FontColor(Accent);
                });
                c.Item().PaddingTop(3).Text(string.Join("  •  ",new[]{cfg["Clinic:Address"] ?? "Chưa cấu hình địa chỉ",cfg["Clinic:Phone"] ?? "Chưa cấu hình điện thoại"})).FontSize(9).FontColor(Muted);
                c.Item().PaddingTop(9).BorderTop(1).BorderColor(Accent).PaddingTop(11).AlignCenter().Text(title).Bold().FontSize(17);
                if(draft!=null) c.Item().PaddingTop(6).AlignCenter().Text("BẢN NHÁP · "+draft).Bold().FontSize(10).FontColor("#992D21");
                c.Item().Height(10);
            });
            page.Content().Column(c=>{c.Spacing(5);body(c);});
            page.Footer().PaddingTop(8).BorderTop(1).BorderColor("#CCD8DE").PaddingTop(6).Row(r=>{
                r.RelativeItem().Text("Bản mô phỏng nội bộ  •  Không có chữ ký số").FontSize(9).FontColor(Muted);
                r.AutoItem().Text(t=>{t.Span("Trang ");t.CurrentPageNumber();t.Span(" / ");t.TotalPages();});
            });
        })).GeneratePdf();
    }
    public static void Section(ColumnDescriptor c,string text)=>c.Item().EnsureSpace(48).PaddingTop(5).Background("#E9F3F3").Padding(6).Text(text).Bold().FontColor(Accent);
    public static void Field(ColumnDescriptor c,string key,object? value,bool optional=false)
    {
        var text=value?.ToString()?.Trim();
        if(optional && string.IsNullOrEmpty(text))return;
        c.Item().Text(t=>{t.Span(key+"   ").Bold();t.Span(string.IsNullOrEmpty(text)?"Chưa ghi nhận":text);});
    }
    public static void Patient(ColumnDescriptor c,BenhNhan p,LanKham? v,bool rx=false)
    {
        Section(c,"Thông tin người bệnh");
        Field(c,"Họ và tên",p.HoTen);
        Field(c,"Mã người bệnh",p.MaBn);
        if(v!=null)Field(c,"Mã hồ sơ", (v.IdHoSoNavigation?.MaHs??"Chưa ghi nhận")+$"     •     Mã lượt khám   {v.Id}");
        if(rx)Field(c,"Số định danh hoặc giấy tờ",p.Cccd,true);
        var skip=rx && FormRules.Exempt(p);
        Field(c,"Ngày sinh",p.NgaySinh?.ToString("dd/MM/yyyy"),skip);
        if(!skip || FormRules.Sex(p.GioiTinh)!="Chưa xác định")Field(c,"Giới tính",FormRules.Sex(p.GioiTinh));
        Field(c,"Nơi cư trú",FormRules.Address(p),skip);
    }
    public static void Sign(ColumnDescriptor c,string role,string? name,DateTime? when,long? confirmedBy=null)
    {
        c.Item().ShowEntire().PaddingTop(6).AlignRight().Width(245).Column(s=>{
            if(when.HasValue)s.Item().AlignCenter().Text(when.Value.ToString("HH:mm · dd/MM/yyyy")).FontSize(9).FontColor(Muted);
            s.Item().AlignCenter().Text(role).Bold();
            if (confirmedBy is > 0 && when.HasValue)
            {
                s.Item().AlignCenter().Width(90).Svg(SampleSignature.Svg(confirmedBy.Value)).FitWidth();
                s.Item().AlignCenter().Text("Chữ ký mẫu").Italic().FontSize(8).FontColor(Muted);
            }
            else s.Item().Height(34);
            if(!string.IsNullOrWhiteSpace(name))s.Item().AlignCenter().Text(name);
        });
    }
    public static void Cell(IContainer box,string? s,bool head=false)=>box.Background(head?"#18435E":"#F4F7F9")
        .Border(0.5f).BorderColor("#FFFFFF").Padding(5).Text(s??"").FontColor(head?"#FFFFFF":Ink).FontSize(9.5f);
}
