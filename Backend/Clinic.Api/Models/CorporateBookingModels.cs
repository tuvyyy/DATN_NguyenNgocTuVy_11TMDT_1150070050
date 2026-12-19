using System;
using System.Collections.Generic;

namespace Clinic.Api.Models;

public partial class DatLich
{
    public long? IdDoanKham { get; set; }
    public long? IdGoiKhamDoan { get; set; }
    public virtual DoanKham? IdDoanKhamNavigation { get; set; }
    public virtual GoiKhamDoan? IdGoiKhamDoanNavigation { get; set; }
}

public partial class HoSoBenhAn
{
    public long? IdDoanKham { get; set; }
    public virtual DoanKham? IdDoanKhamNavigation { get; set; }
}

public partial class HoaDon
{
    public long? IdDoanKham { get; set; }
    public virtual DoanKham? IdDoanKhamNavigation { get; set; }
}

public class GoiKhamDoan
{
    public long Id { get; set; }
    public string MaGoi { get; set; } = null!;
    public string TenGoi { get; set; } = null!;
    public string? MoTa { get; set; }
    public decimal GiaGoi { get; set; }
    public bool HoatDong { get; set; } = true;
    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }

    public virtual ICollection<GoiKhamDoanCt> ChiTiets { get; set; } = new List<GoiKhamDoanCt>();
}

public class GoiKhamDoanCt
{
    public long Id { get; set; }
    public long IdGoi { get; set; }
    public string LoaiMuc { get; set; } = null!; // "DICH_VU" | "DVKT"
    public long? IdDichVu { get; set; }
    public int? IdDvkt { get; set; }
    public int SoLuong { get; set; } = 1;
    public decimal DonGia { get; set; }
    public string? GhiChu { get; set; }

    public virtual GoiKhamDoan? IdGoiNavigation { get; set; }
    public virtual DichVu? IdDichVuNavigation { get; set; }
    public virtual Dvkt? IdDvktNavigation { get; set; }
}

public class DoanKham
{
    public long Id { get; set; }
    public string MaDoan { get; set; } = null!;
    public string TenCongTy { get; set; } = null!;
    public string? MaSoThue { get; set; }
    public string? NguoiLienHe { get; set; }
    public string? SdtLienHe { get; set; }
    public string? EmailLienHe { get; set; }
    public DateOnly NgayKham { get; set; }
    public TimeOnly GioBatDau { get; set; }
    public int SoNguoiMoiKhung { get; set; } = 20;
    public int ThoiLuongKhungPhut { get; set; } = 60;
    public long? IdGoiMacDinh { get; set; }
    public string TrangThai { get; set; } = "DANG_MO";
    public long? IdHoaDonTong { get; set; }
    public string? GhiChu { get; set; }
    public long? IdNguoiTao { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }

    public virtual GoiKhamDoan? IdGoiMacDinhNavigation { get; set; }
    public virtual HoaDon? IdHoaDonTongNavigation { get; set; }
    public virtual NguoiDung? IdNguoiTaoNavigation { get; set; }
    public virtual ICollection<DatLich> DatLiches { get; set; } = new List<DatLich>();
}
