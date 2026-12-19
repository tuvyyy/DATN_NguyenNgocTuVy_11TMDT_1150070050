-- Áp dụng một lần trước khi chạy phiên bản biểu mẫu. Không chuyển đổi giá trị cũ.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.benh_nhan')
    AND name='gioi_tinh' AND TYPE_NAME(user_type_id)='varchar' AND max_length=10)
    ALTER TABLE dbo.benh_nhan ALTER COLUMN gioi_tinh nvarchar(10) NULL;
IF COL_LENGTH('dbo.dvkt_ket_qua', 'nguoi_nhap_id') IS NULL
    ALTER TABLE dbo.dvkt_ket_qua ADD nguoi_nhap_id bigint NULL;
IF COL_LENGTH('dbo.dvkt_ket_qua', 'nhap_luc') IS NULL
    ALTER TABLE dbo.dvkt_ket_qua ADD nhap_luc datetime2 NULL;
IF COL_LENGTH('dbo.dvkt_ket_qua', 'ket_luan_ct') IS NULL
    ALTER TABLE dbo.dvkt_ket_qua ADD ket_luan_ct nvarchar(2000) NULL;
IF COL_LENGTH('dbo.dvkt_ket_qua', 'di_ung_ct') IS NULL
    ALTER TABLE dbo.dvkt_ket_qua ADD di_ung_ct nvarchar(500) NULL;
IF COL_LENGTH('dbo.dvkt_ket_qua', 'dan_do_ct') IS NULL
    ALTER TABLE dbo.dvkt_ket_qua ADD dan_do_ct nvarchar(1000) NULL;
IF COL_LENGTH('dbo.dvkt_ket_qua', 'lan_chup') IS NULL
    ALTER TABLE dbo.dvkt_ket_qua ADD lan_chup int NULL;
IF COL_LENGTH('dbo.dvkt_ket_qua', 'bac_si_doc_id') IS NULL
    ALTER TABLE dbo.dvkt_ket_qua ADD bac_si_doc_id bigint NULL;
IF COL_LENGTH('dbo.dvkt_ket_qua', 'xac_nhan_luc') IS NULL
    ALTER TABLE dbo.dvkt_ket_qua ADD xac_nhan_luc datetime2 NULL;
IF COL_LENGTH('dbo.dvkt_ket_qua', 'mau_ket_qua') IS NULL
    ALTER TABLE dbo.dvkt_ket_qua ADD mau_ket_qua varchar(12) NULL;
IF COL_LENGTH('dbo.don_thuoc', 'ma_don_in') IS NULL
    ALTER TABLE dbo.don_thuoc ADD ma_don_in varchar(14) NULL;
IF COL_LENGTH('dbo.don_thuoc', 'nguoi_dua_tre') IS NULL
    ALTER TABLE dbo.don_thuoc ADD nguoi_dua_tre nvarchar(120) NULL;
IF COL_LENGTH('dbo.don_thuoc', 'can_nang_ke') IS NULL
    ALTER TABLE dbo.don_thuoc ADD can_nang_ke float NULL;
IF COL_LENGTH('dbo.don_thuoc', 'ma_bao_hiem') IS NULL
    ALTER TABLE dbo.don_thuoc ADD ma_bao_hiem nvarchar(30) NULL;
IF COL_LENGTH('dbo.don_thuoc', 'lien_he_ke') IS NULL
    ALTER TABLE dbo.don_thuoc ADD lien_he_ke nvarchar(30) NULL;
IF COL_LENGTH('dbo.chi_tiet_don_thuoc','hoat_chat_ke') IS NULL
    ALTER TABLE dbo.chi_tiet_don_thuoc ADD hoat_chat_ke nvarchar(250) NULL;
IF COL_LENGTH('dbo.chi_tiet_don_thuoc','ham_luong_ke') IS NULL
    ALTER TABLE dbo.chi_tiet_don_thuoc ADD ham_luong_ke nvarchar(120) NULL;
IF COL_LENGTH('dbo.chi_tiet_don_thuoc','ten_thuoc_ke') IS NULL
    ALTER TABLE dbo.chi_tiet_don_thuoc ADD ten_thuoc_ke nvarchar(512) NULL;
IF COL_LENGTH('dbo.chi_tiet_don_thuoc', 'duong_dung') IS NULL
    ALTER TABLE dbo.chi_tiet_don_thuoc ADD duong_dung nvarchar(80) NULL;
IF COL_LENGTH('dbo.chi_tiet_don_thuoc', 'loai_ten') IS NULL
    ALTER TABLE dbo.chi_tiet_don_thuoc ADD loai_ten varchar(12) NULL;
IF COL_LENGTH('dbo.chi_dinh_dvkt', 'bac_si_chi_dinh_id') IS NULL
    ALTER TABLE dbo.chi_dinh_dvkt ADD bac_si_chi_dinh_id bigint NULL;
IF COL_LENGTH('dbo.chi_dinh_dvkt', 'chan_doan_chi_dinh') IS NULL
    ALTER TABLE dbo.chi_dinh_dvkt ADD chan_doan_chi_dinh nvarchar(512) NULL;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.don_thuoc') AND name='UX_don_thuoc_ma_don_in')
    EXEC(N'CREATE UNIQUE INDEX UX_don_thuoc_ma_don_in ON dbo.don_thuoc(ma_don_in) WHERE ma_don_in IS NOT NULL');
COMMIT TRANSACTION;
