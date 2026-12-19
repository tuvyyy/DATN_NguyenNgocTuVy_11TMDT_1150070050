:ON ERROR EXIT
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET NUMERIC_ROUNDABORT OFF;

-- Run against a database copy. Names and codes below describe the DACN demo catalog.
IF DB_NAME() NOT LIKE 'DACN[_]COPY[_]%' AND DB_NAME() NOT LIKE 'DACN[_]E2E[_]%'
    THROW 51100, N'Chạy script trên bản sao DACN_COPY_* hoặc CSDL kiểm thử DACN_E2E_*.', 1;

BEGIN TRANSACTION;
DECLARE @lock int;
EXEC @lock = sys.sp_getapplock @Resource = N'DACN.ClinicRoomCatalog', @LockMode = N'Exclusive', @LockOwner = N'Transaction';
IF @lock < 0 THROW 51101, N'Đang có tiến trình cập nhật danh mục khoa phòng.', 1;

IF OBJECT_ID(N'dbo.khoa', N'U') IS NULL
    CREATE TABLE dbo.khoa (
        id int IDENTITY(1,1) CONSTRAINT PK_khoa PRIMARY KEY,
        ma_khoa varchar(24) NOT NULL CONSTRAINT UQ_khoa_ma UNIQUE,
        ten_khoa nvarchar(100) NOT NULL,
        loai varchar(4) NOT NULL CONSTRAINT CK_khoa_loai CHECK (loai IN ('KHOA', 'KHOI')),
        hoat_dong bit NOT NULL CONSTRAINT DF_khoa_hoat_dong DEFAULT 1
    );
IF COL_LENGTH('dbo.phong_kham', 'id_khoa') IS NULL
    ALTER TABLE dbo.phong_kham ADD id_khoa int NULL CONSTRAINT FK_phong_kham_khoa REFERENCES dbo.khoa(id);
IF COL_LENGTH('dbo.phong_thuc_hien', 'id_khoa') IS NULL
    ALTER TABLE dbo.phong_thuc_hien ADD id_khoa int NULL CONSTRAINT FK_phong_thuc_hien_khoa REFERENCES dbo.khoa(id);
IF COL_LENGTH('dbo.phong_thuc_hien', 'ma_phong') IS NULL
    ALTER TABLE dbo.phong_thuc_hien ADD ma_phong varchar(20) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.phong_thuc_hien') AND name = 'UX_phong_thuc_hien_ma')
    CREATE UNIQUE INDEX UX_phong_thuc_hien_ma ON dbo.phong_thuc_hien(ma_phong) WHERE ma_phong IS NOT NULL;

DECLARE @khu int = (SELECT id FROM dbo.khu_tiep_don WHERE ma_khu = 'KHU_A' AND hoat_dong = 1);
IF @khu IS NULL THROW 51102, N'Không tìm thấy Khu A đang hoạt động.', 1;

INSERT dbo.khoa (ma_khoa, ten_khoa, loai)
SELECT v.ma, v.ten, v.loai FROM (VALUES
    ('NOI_LIEN', N'Khoa Nội và Liên chuyên khoa', 'KHOA'),
    ('NGOAI', N'Khoa Ngoại', 'KHOA'),
    ('SAN_NHI', N'Khoa Sản – Nhi', 'KHOA'),
    ('YHCT', N'Khoa Y học cổ truyền', 'KHOA'),
    ('HO_TRO', N'Khối chức năng', 'KHOI')
) v(ma,ten,loai) WHERE NOT EXISTS (SELECT 1 FROM dbo.khoa k WHERE k.ma_khoa = v.ma);

DECLARE @rooms TABLE (ma varchar(20) PRIMARY KEY, ten nvarchar(100), khoa varchar(24));
INSERT @rooms VALUES
    ('PK-NOI', N'Phòng khám Nội', 'NOI_LIEN'), ('PK-NGOAI', N'Phòng khám Ngoại', 'NGOAI'),
    ('PK-SAN', N'Phòng khám Sản phụ khoa', 'SAN_NHI'), ('PK-NHI', N'Phòng khám Nhi', 'SAN_NHI'),
    ('PK-LIEN', N'Phòng khám Liên chuyên khoa', 'NOI_LIEN'), ('PK-YHCT', N'Phòng khám Y học cổ truyền', 'YHCT');
INSERT dbo.phong_kham (ma_phong, ten_phong, khoa_phong, id_khoa, id_khu_tiep_don, hoat_dong)
SELECT r.ma, r.ten, k.ten_khoa, k.id, @khu, 1 FROM @rooms r JOIN dbo.khoa k ON k.ma_khoa = r.khoa
WHERE NOT EXISTS (SELECT 1 FROM dbo.phong_kham p WHERE p.ma_phong = r.ma);

DECLARE @legacy TABLE (ma varchar(20) PRIMARY KEY, ma_moi varchar(20));
INSERT @legacy VALUES
    ('PK01','PK-NOI'), ('PK02','PK-NGOAI'), ('PK03','PK-LIEN'), ('PK04','PK-LIEN'), ('PK05','PK-SAN'),
    ('PK06','PK-SAN'), ('PK07','PK-LIEN'), ('PK08','PK-NOI'), ('PK09','PK-NGOAI'), ('PK10','PK-NOI'),
    ('PK11','PK-NOI'), ('PK12','PK-NOI'), ('PK13','PK-NHI'), ('PK14','PK-YHCT'), ('PK15','PK-NOI'),
    ('PK001','PK-NGOAI'), ('PK002','PK-NOI'), ('PK003','PK-LIEN'), ('PK004','PK-LIEN'), ('PK005','PK-LIEN'),
    ('PK006','PK-LIEN'), ('PK007','PK-NOI'), ('PK008','PK-NOI'), ('PK009','PK-NOI'), ('PK010','PK-SAN'),
    ('PK011','PK-NHI'), ('PK012','PK-NGOAI'), ('PK013','PK-YHCT'), ('PK014','PK-NOI'), ('PK015','PK-NOI');

DECLARE @services TABLE (ma varchar(20) PRIMARY KEY, phong varchar(20), ten nvarchar(100));
INSERT @services VALUES
    ('DV01','PK-NOI',N'Khám Nội tổng quát'), ('DV02','PK-NGOAI',N'Khám Ngoại thần kinh'),
    ('DV03','PK-LIEN',N'Khám Tai Mũi Họng'), ('DV04','PK-LIEN',N'Khám Răng Hàm Mặt'),
    ('DV05','PK-LIEN',N'Khám Mắt'), ('DV06','PK-SAN',N'Khám Sản phụ khoa'),
    ('DV07','PK-LIEN',N'Khám Da liễu'), ('DV08','PK-NOI',N'Khám Nội tiết'),
    ('DV09','PK-NGOAI',N'Khám Cơ Xương Khớp'), ('DV10','PK-NOI',N'Khám Tim mạch'),
    ('DV11','PK-NOI',N'Khám Hô hấp'), ('DV12','PK-NOI',N'Khám Tiêu hóa'),
    ('DV13','PK-YHCT',N'Khám Y học cổ truyền'), ('DV14','PK-NOI',N'Khám Dinh dưỡng'),
    ('DV15','PK-NGOAI',N'Khám Ngoại tiết niệu'), ('DV16','PK-NHI',N'Khám Nhi'),
    ('DV17','PK-NOI',N'Khám Nội tiết niệu'), ('DV18','PK-LIEN',N'Khám Tai Mũi Họng (BSCKII)'),
    ('DV19','PK-LIEN',N'Khám Mắt (BSCKII)'), ('DV20','PK-LIEN',N'Khám Răng Hàm Mặt (BSCKII)'),
    ('DV21','PK-LIEN',N'Khám Da liễu (BSCKII)'), ('DV22','PK-NOI',N'Khám Tim mạch (BSCKII)'),
    ('DV23','PK-NOI',N'Khám Tiêu hóa (BSCKII)'), ('DV24','PK-NOI',N'Khám Nội tiết (BSCKII)'),
    ('DV25','PK-SAN',N'Khám Sản phụ khoa (BSCKII)'), ('DV26','PK-NHI',N'Khám Nhi (BSCKII)'),
    ('DV27','PK-NGOAI',N'Khám Cơ Xương Khớp (BSCKII)'), ('DV28','PK-YHCT',N'Khám Đông y'),
    ('DV29','PK-NOI',N'Khám Dinh dưỡng (BSCKII)'), ('DV30','PK-NOI',N'Khám Tổng quát');

IF (SELECT COUNT(*) FROM dbo.dich_vu d JOIN @services s ON d.ma = s.ma) <> 30
    THROW 51103, N'Danh mục không khớp 30 mã DV01–DV30. Cần kiểm tra bản sao nguồn.', 1;
IF EXISTS (SELECT 1 FROM dbo.dich_vu d JOIN dbo.phong_kham p ON p.id = d.id_phong JOIN @legacy l ON l.ma = p.ma_phong WHERE d.hoat_dong = 1 AND NOT EXISTS (SELECT 1 FROM @services s WHERE s.ma = d.ma))
    THROW 51104, N'Có dịch vụ ngoài danh sách đang dùng phòng sắp ngừng hoạt động.', 1;

-- Keep original price records. Matching rows at the new room use the same amounts and validity dates.
INSERT dbo.dich_vu_gia (id_dich_vu, don_gia, ngay_ap_dung, ngay_het_han, doi_tuong_ap_dung, id_phong, ghi_chu, hoat_dong)
SELECT DISTINCT g.id_dich_vu, g.don_gia, g.ngay_ap_dung, g.ngay_het_han, g.doi_tuong_ap_dung, p.id, g.ghi_chu, g.hoat_dong
FROM dbo.dich_vu_gia g JOIN dbo.dich_vu d ON d.id = g.id_dich_vu
JOIN @services s ON s.ma = d.ma JOIN dbo.phong_kham p ON p.ma_phong = s.phong
JOIN dbo.phong_kham old ON old.id = g.id_phong JOIN @legacy l ON l.ma = old.ma_phong
WHERE NOT EXISTS (SELECT 1 FROM dbo.dich_vu_gia existing WHERE existing.id_dich_vu = g.id_dich_vu AND existing.id_phong = p.id
    AND existing.ngay_ap_dung = g.ngay_ap_dung AND ISNULL(existing.ngay_het_han,'99991231') = ISNULL(g.ngay_het_han,'99991231')
    AND ISNULL(existing.doi_tuong_ap_dung,N'') = ISNULL(g.doi_tuong_ap_dung,N'') AND existing.don_gia = g.don_gia
    AND ISNULL(existing.hoat_dong,0) = ISNULL(g.hoat_dong,0));

UPDATE d SET d.id_phong = p.id, d.ten = s.ten
FROM dbo.dich_vu d JOIN @services s ON s.ma = d.ma JOIN dbo.phong_kham p ON p.ma_phong = s.phong;

-- Copy valid doctor assignments by the old room's specialty. Keep old scope for unfinished visits.
INSERT dbo.bac_si_phong (id_bac_si, id_phong)
SELECT DISTINCT b.id_bac_si, p.id FROM dbo.bac_si_phong b JOIN dbo.nguoi_dung u ON u.id = b.id_bac_si AND ISNULL(u.hoat_dong,1) = 1
JOIN dbo.phong_kham old ON old.id = b.id_phong JOIN @legacy l ON l.ma = old.ma_phong
JOIN dbo.phong_kham p ON p.ma_phong = l.ma_moi
WHERE EXISTS (SELECT 1 FROM dbo.nguoi_dung_vai_tro ur JOIN dbo.vai_tro r ON r.id = ur.id_vai_tro WHERE ur.id_nguoi_dung = b.id_bac_si AND r.ten = 'BAC_SI')
AND NOT EXISTS (SELECT 1 FROM dbo.bac_si_phong existing WHERE existing.id_bac_si = b.id_bac_si AND existing.id_phong = p.id);

UPDATE old SET old.hoat_dong = 0, old.id_khoa = p.id_khoa
FROM dbo.phong_kham old JOIN @legacy l ON l.ma = old.ma_phong JOIN dbo.phong_kham p ON p.ma_phong = l.ma_moi;

DECLARE @support int = (SELECT id FROM dbo.khoa WHERE ma_khoa = 'HO_TRO');
INSERT dbo.phong_thuc_hien (ma_phong, ten_phong, id_khoa, id_khu_tiep_don, hoat_dong)
SELECT v.ma, v.ten, @support, @khu, 1 FROM (VALUES
    ('CN-XN', N'Phòng Xét nghiệm'), ('CN-CDHA', N'Phòng Chẩn đoán hình ảnh'),
    ('CN-THUOC', N'Nhà thuốc'), ('CN-TIEPDON', N'Phòng Tiếp nhận – Thu ngân')
) v(ma,ten) WHERE NOT EXISTS (SELECT 1 FROM dbo.phong_thuc_hien p WHERE p.ma_phong = v.ma);

UPDATE dbo.phong_thuc_hien SET hoat_dong = 0, id_khoa = @support
WHERE ma_phong IS NULL AND ten_phong IN (N'XN Sinh hóa',N'XN Huyết học',N'XN Miễn dịch – Vi sinh',N'XN Nước tiểu',N'Điện tim (ECG)',N'Phòng Siêu âm 1',N'Phòng Siêu âm 2',N'Phòng Siêu âm tim',N'Phòng X-quang',N'Phòng CT Scan',N'Phòng MRI',N'Phòng Nội soi');

INSERT dbo.dvkt_phong (id_dvkt, id_phong)
SELECT d.id, p.id FROM dbo.dvkt d JOIN dbo.nhom_dvkt g ON g.id = d.id_nhom
JOIN dbo.phong_thuc_hien p ON p.ma_phong = CASE g.ten_nhom WHEN N'Xét nghiệm' THEN 'CN-XN' WHEN N'Chẩn đoán hình ảnh' THEN 'CN-CDHA' END
WHERE NOT EXISTS (SELECT 1 FROM dbo.dvkt_phong l WHERE l.id_dvkt = d.id AND l.id_phong = p.id);

IF EXISTS (SELECT 1 FROM dbo.dich_vu d JOIN @services s ON s.ma = d.ma JOIN dbo.phong_kham p ON p.id = d.id_phong WHERE p.hoat_dong <> 1 OR p.ma_phong <> s.phong OR p.id_khoa IS NULL)
    THROW 51105, N'Có dịch vụ khám chưa được chuyển vào cơ cấu mới.', 1;
COMMIT TRANSACTION;

SELECT k.ten_khoa, p.ma_phong, p.ten_phong,
    (SELECT COUNT(*) FROM dbo.dich_vu d WHERE d.id_phong=p.id AND d.hoat_dong=1) AS so_dich_vu,
    (SELECT COUNT(*) FROM dbo.bac_si_phong b WHERE b.id_phong=p.id) AS so_phan_cong
FROM dbo.phong_kham p JOIN dbo.khoa k ON k.id=p.id_khoa WHERE p.hoat_dong=1 ORDER BY k.id,p.id;
SELECT k.ten_khoa, p.ma_phong, p.ten_phong FROM dbo.phong_thuc_hien p JOIN dbo.khoa k ON k.id=p.id_khoa WHERE p.hoat_dong=1 ORDER BY p.id;
