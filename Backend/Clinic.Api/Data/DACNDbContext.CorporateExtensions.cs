using Clinic.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Data;

public partial class DACNDbContext
{
    public virtual DbSet<GoiKhamDoan> GoiKhamDoans { get; set; }
    public virtual DbSet<GoiKhamDoanCt> GoiKhamDoanCts { get; set; }
    public virtual DbSet<DoanKham> DoanKhams { get; set; }

    private static void ConfigureCorporateBooking(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<GoiKhamDoan>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("PK_goi_kham_doan");
            entity.ToTable("goi_kham_doan");
            entity.HasIndex(e => e.MaGoi, "UX_goi_kham_doan_ma").IsUnique();

            entity.Property(e => e.Id).HasColumnName("id");
            entity.Property(e => e.MaGoi).HasMaxLength(40).IsUnicode(false).HasColumnName("ma_goi");
            entity.Property(e => e.TenGoi).HasMaxLength(200).HasColumnName("ten_goi");
            entity.Property(e => e.MoTa).HasMaxLength(500).HasColumnName("mo_ta");
            entity.Property(e => e.GiaGoi).HasColumnType("decimal(18, 2)").HasColumnName("gia_goi");
            entity.Property(e => e.HoatDong).HasDefaultValue(true).HasColumnName("hoat_dong");
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("(getdate())").HasColumnType("datetime").HasColumnName("created_at");
            entity.Property(e => e.UpdatedAt).HasColumnType("datetime").HasColumnName("updated_at");
        });

        modelBuilder.Entity<GoiKhamDoanCt>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("PK_goi_kham_doan_ct");
            entity.ToTable("goi_kham_doan_ct");

            entity.Property(e => e.Id).HasColumnName("id");
            entity.Property(e => e.IdGoi).HasColumnName("id_goi");
            entity.Property(e => e.LoaiMuc).HasMaxLength(20).IsUnicode(false).HasColumnName("loai_muc");
            entity.Property(e => e.IdDichVu).HasColumnName("id_dich_vu");
            entity.Property(e => e.IdDvkt).HasColumnName("id_dvkt");
            entity.Property(e => e.SoLuong).HasDefaultValue(1).HasColumnName("so_luong");
            entity.Property(e => e.DonGia).HasColumnType("decimal(18, 2)").HasColumnName("don_gia");
            entity.Property(e => e.GhiChu).HasMaxLength(300).HasColumnName("ghi_chu");

            entity.HasOne(d => d.IdGoiNavigation)
                .WithMany(p => p.ChiTiets)
                .HasForeignKey(d => d.IdGoi)
                .OnDelete(DeleteBehavior.Cascade)
                .HasConstraintName("FK_goi_kham_doan_ct_goi");

            entity.HasOne(d => d.IdDichVuNavigation)
                .WithMany()
                .HasForeignKey(d => d.IdDichVu)
                .HasConstraintName("FK_goi_kham_doan_ct_dv");

            entity.HasOne(d => d.IdDvktNavigation)
                .WithMany()
                .HasForeignKey(d => d.IdDvkt)
                .HasConstraintName("FK_goi_kham_doan_ct_dvkt");
        });

        modelBuilder.Entity<DoanKham>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("PK_doan_kham");
            entity.ToTable("doan_kham");
            entity.HasIndex(e => e.MaDoan, "UX_doan_kham_ma").IsUnique();

            entity.Property(e => e.Id).HasColumnName("id");
            entity.Property(e => e.MaDoan).HasMaxLength(40).IsUnicode(false).HasColumnName("ma_doan");
            entity.Property(e => e.TenCongTy).HasMaxLength(250).HasColumnName("ten_cong_ty");
            entity.Property(e => e.MaSoThue).HasMaxLength(50).IsUnicode(false).HasColumnName("ma_so_thue");
            entity.Property(e => e.NguoiLienHe).HasMaxLength(150).HasColumnName("nguoi_lien_he");
            entity.Property(e => e.SdtLienHe).HasMaxLength(30).IsUnicode(false).HasColumnName("sdt_lien_he");
            entity.Property(e => e.EmailLienHe).HasMaxLength(150).IsUnicode(false).HasColumnName("email_lien_he");
            entity.Property(e => e.NgayKham).HasColumnName("ngay_kham");
            entity.Property(e => e.GioBatDau).HasColumnName("gio_bat_dau");
            entity.Property(e => e.SoNguoiMoiKhung).HasDefaultValue(20).HasColumnName("so_nguoi_moi_khung");
            entity.Property(e => e.ThoiLuongKhungPhut).HasDefaultValue(60).HasColumnName("thoi_luong_khung_phut");
            entity.Property(e => e.IdGoiMacDinh).HasColumnName("id_goi_mac_dinh");
            entity.Property(e => e.TrangThai).HasMaxLength(30).IsUnicode(false).HasDefaultValue("DANG_MO").HasColumnName("trang_thai");
            entity.Property(e => e.IdHoaDonTong).HasColumnName("id_hoa_don_tong");
            entity.Property(e => e.GhiChu).HasMaxLength(500).HasColumnName("ghi_chu");
            entity.Property(e => e.IdNguoiTao).HasColumnName("id_nguoi_tao");
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("(getdate())").HasColumnType("datetime").HasColumnName("created_at");
            entity.Property(e => e.UpdatedAt).HasColumnType("datetime").HasColumnName("updated_at");

            entity.HasOne(d => d.IdGoiMacDinhNavigation)
                .WithMany()
                .HasForeignKey(d => d.IdGoiMacDinh)
                .HasConstraintName("FK_doan_kham_goi");

            entity.HasOne(d => d.IdHoaDonTongNavigation)
                .WithMany()
                .HasForeignKey(d => d.IdHoaDonTong)
                .HasConstraintName("FK_doan_kham_hd");

            entity.HasOne(d => d.IdNguoiTaoNavigation)
                .WithMany()
                .HasForeignKey(d => d.IdNguoiTao)
                .HasConstraintName("FK_doan_kham_user");
        });

        modelBuilder.Entity<DatLich>(entity =>
        {
            entity.Property(e => e.IdDoanKham).HasColumnName("id_doan_kham");
            entity.Property(e => e.IdGoiKhamDoan).HasColumnName("id_goi_kham_doan");

            entity.HasOne(d => d.IdDoanKhamNavigation)
                .WithMany(p => p.DatLiches)
                .HasForeignKey(d => d.IdDoanKham)
                .HasConstraintName("FK_dat_lich_doan_kham");

            entity.HasOne(d => d.IdGoiKhamDoanNavigation)
                .WithMany()
                .HasForeignKey(d => d.IdGoiKhamDoan)
                .HasConstraintName("FK_dat_lich_goi_kham_doan");
        });

        modelBuilder.Entity<HoSoBenhAn>(entity =>
        {
            entity.Property(e => e.IdDoanKham).HasColumnName("id_doan_kham");
            entity.HasOne(d => d.IdDoanKhamNavigation)
                .WithMany()
                .HasForeignKey(d => d.IdDoanKham)
                .HasConstraintName("FK_ho_so_benh_an_doan_kham");
        });

        modelBuilder.Entity<HoaDon>(entity =>
        {
            entity.Property(e => e.IdDoanKham).HasColumnName("id_doan_kham");
            entity.HasOne(d => d.IdDoanKhamNavigation)
                .WithMany()
                .HasForeignKey(d => d.IdDoanKham)
                .HasConstraintName("FK_hoa_don_doan_kham");
        });
    }
}
