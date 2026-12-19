using System.ComponentModel.DataAnnotations.Schema;
using System.ComponentModel.DataAnnotations;

namespace Clinic.Api.Models;

public partial class DvktKetQua
{
    [Column("nguoi_nhap_id", TypeName = "bigint")] public long? NguoiNhapId { get; set; }
    [Column("nhap_luc", TypeName = "datetime2"), ConcurrencyCheck] public DateTime? NhapLuc { get; set; }
    [Column("ket_luan_ct", TypeName = "nvarchar(2000)"), MaxLength(2000)] public string? KetLuanCt { get; set; }
    [Column("di_ung_ct", TypeName = "nvarchar(500)"), MaxLength(500)] public string? DiUngCt { get; set; }
    [Column("dan_do_ct", TypeName = "nvarchar(1000)"), MaxLength(1000)] public string? DanDoCt { get; set; }
    [Column("lan_chup", TypeName = "int")] public int? LanChup { get; set; }
    [Column("bac_si_doc_id", TypeName = "bigint")] public long? BacSiDocId { get; set; }
    [Column("xac_nhan_luc", TypeName = "datetime2"), ConcurrencyCheck] public DateTime? XacNhanLuc { get; set; }
    [Column("mau_ket_qua", TypeName = "varchar(12)"), MaxLength(12)] public string? MauKetQua { get; set; }
}

public partial class DonThuoc
{
    [Column("ma_don_in", TypeName = "varchar(14)"), MaxLength(14)] public string? MaDonIn { get; set; }
    [Column("nguoi_dua_tre", TypeName = "nvarchar(120)"), MaxLength(120)] public string? NguoiDuaTre { get; set; }
    [Column("can_nang_ke", TypeName = "float")] public double? CanNangKe { get; set; }
    [Column("ma_bao_hiem", TypeName = "nvarchar(30)"), MaxLength(30)] public string? MaBaoHiem { get; set; }
    [Column("lien_he_ke", TypeName = "nvarchar(30)"), MaxLength(30)] public string? LienHeKe { get; set; }
}

public partial class ChiTietDonThuoc
{
    [Column("hoat_chat_ke"), MaxLength(250)] public string? HoatChatKe {get;set;}
    [Column("ham_luong_ke"), MaxLength(120)] public string? HamLuongKe {get;set;}
    [Column("ten_thuoc_ke"), MaxLength(512)] public string? TenThuocKe {get;set;}
    [Column("duong_dung", TypeName = "nvarchar(80)"), MaxLength(80)] public string? DuongDung { get; set; }
    [Column("loai_ten", TypeName = "varchar(12)"), MaxLength(12)] public string? LoaiTen { get; set; }
}

public partial class ChiDinhDvkt
{
    [Column("bac_si_chi_dinh_id", TypeName = "bigint")] public long? BacSiChiDinhId { get; set; }
    [Column("chan_doan_chi_dinh", TypeName = "nvarchar(512)"), MaxLength(512)] public string? ChanDoanChiDinh { get; set; }
}
