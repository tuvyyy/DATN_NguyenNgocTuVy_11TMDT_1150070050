USE [DACN];
SET QUOTED_IDENTIFIER ON;
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
BEGIN TRANSACTION;

-- Chỉ hợp nhất các cặp đã đối chiếu cùng tên và cùng khu ở DACN.
DECLARE @codes TABLE (oldCode varchar(12) PRIMARY KEY, keepCode varchar(12));
INSERT @codes VALUES
('PK001','PK02'), ('PK03','PK003'), ('PK005','PK04'), ('PK006','PK07'),
('PK007','PK10'), ('PK008','PK11'), ('PK009','PK12'), ('PK010','PK05'),
('PK06','PK05'), ('PK011','PK13'), ('PK15','PK014');

DECLARE @rooms TABLE (oldId int PRIMARY KEY, keepId int);
INSERT @rooms
SELECT o.id,k.id FROM @codes c
JOIN dbo.phong_kham o WITH (UPDLOCK) ON o.ma_phong=c.oldCode
JOIN dbo.phong_kham k WITH (UPDLOCK) ON k.ma_phong=c.keepCode
WHERE o.id_khu_tiep_don=2 AND k.id_khu_tiep_don=2
AND TRIM(o.ten_phong) COLLATE Vietnamese_CI_AS=TRIM(k.ten_phong);
IF @@ROWCOUNT<>11 THROW 51200,'Unexpected DACN room mapping',1;

DECLARE @visits TABLE (src int, dest int);
DECLARE @assigned TABLE (doctor bigint, dest int);
DECLARE @enabled int, @disabled int, @appointments int, @removed int;

-- PK003 đã bị tắt ở đợt trước. Khôi phục phòng đích trong cùng giao dịch.
UPDATE p SET hoat_dong=1 FROM dbo.phong_kham p
WHERE p.id IN (SELECT keepId FROM @rooms) AND ISNULL(p.hoat_dong,0)=0;
SET @enabled=@@ROWCOUNT;

UPDATE l SET id_phong=r.keepId
OUTPUT deleted.id_phong,inserted.id_phong INTO @visits
FROM dbo.lan_kham l JOIN @rooms r ON r.oldId=l.id_phong
WHERE l.trang_thai IN ('TIEP_DON','CHO_KHAM','DANG_KHAM','CHO_THUC_HIEN','CHO_THANH_TOAN','DA_THANH_TOAN')
  AND l.thoi_gian_ket_thuc IS NULL;
IF EXISTS (SELECT 1 FROM dbo.lan_kham l JOIN @rooms r ON r.oldId=l.id_phong
           WHERE ISNULL(l.trang_thai,'') NOT IN ('DA_KHAM','DA_DONG','HUY','DA_HUY')
           AND l.thoi_gian_ket_thuc IS NULL)
    THROW 51201,'Unrecognized pending visit status',1;

UPDATE d SET id_phong=r.keepId FROM dbo.dat_lich d JOIN @rooms r ON r.oldId=d.id_phong
WHERE d.trang_thai='DA_DAT' AND ISNULL(d.active,1)=1;
SET @appointments=@@ROWCOUNT;
-- dvkt_phong tham chiếu phong_thuc_hien. Giữ nguyên kham_benh_audit_logs.
-- DACN không có nguoi_dung.id_phong. Dừng nếu xuất hiện tham chiếu chưa rà soát.
IF EXISTS (SELECT 1 FROM sys.columns c JOIN sys.tables t ON t.object_id=c.object_id
           WHERE c.name='id_phong' AND t.name NOT IN
           ('lan_kham','dat_lich','bac_si_phong','kham_benh_audit_logs','dich_vu','dich_vu_gia','dvkt_phong'))
    THROW 51205,'Review new room references before merging',1;

INSERT dbo.bac_si_phong(id_bac_si,id_phong)
OUTPUT inserted.id_bac_si,inserted.id_phong INTO @assigned
SELECT DISTINCT b.id_bac_si,r.keepId FROM dbo.bac_si_phong b JOIN @rooms r ON b.id_phong=r.oldId
WHERE NOT EXISTS (SELECT 1 FROM dbo.bac_si_phong k WHERE k.id_bac_si=b.id_bac_si AND k.id_phong=r.keepId);
DELETE b FROM dbo.bac_si_phong b JOIN @rooms r ON r.oldId=b.id_phong
WHERE EXISTS (SELECT 1 FROM dbo.bac_si_phong k WHERE k.id_bac_si=b.id_bac_si AND k.id_phong=r.keepId);
SET @removed=@@ROWCOUNT;

-- Dịch vụ và giá hiện hành đi cùng nhau. Một số dịch vụ gốc lệch chuyên khoa.
-- DV15 Ngoại Tiết Niệu chưa có phòng phù hợp, giữ nguyên liên kết cũ ở PK15.
DECLARE @services TABLE (code varchar(12) PRIMARY KEY, src varchar(12), dest varchar(12), specialty nvarchar(60));
INSERT @services VALUES
('DV05','PK05','PK004',N'Mắt'), ('DV06','PK06','PK05',N'Sản Phụ khoa'),
('DV13','PK13','PK14',N'Y học cổ truyền'), ('DV14','PK14','PK014',N'Dinh Dưỡng'),
('DV16','PK001','PK13',N'Nhi'), ('DV18','PK03','PK003',N'Tai Mũi Họng'), ('DV03','PK03','PK003',N'Tai Mũi Họng'),
('DV20','PK005','PK04',N'Răng Hàm Mặt'), ('DV21','PK006','PK07',N'Da Liễu'),
('DV22','PK007','PK10',N'Tim Mạch'), ('DV23','PK008','PK12',N'Tiêu Hóa'),
('DV24','PK009','PK08',N'Nội Tiết'), ('DV25','PK010','PK05',N'Sản Phụ khoa'),
('DV26','PK011','PK13',N'Nhi');

DECLARE @move TABLE (serviceId bigint PRIMARY KEY, src int, dest int);
INSERT @move
SELECT d.id,o.id,k.id FROM @services m
JOIN dbo.dich_vu d ON d.ma=m.code
JOIN dbo.phong_kham o ON o.ma_phong=m.src
JOIN dbo.phong_kham k ON k.ma_phong=m.dest
WHERE d.id_phong IN(o.id,k.id) AND k.hoat_dong=1
AND d.ten LIKE N'%'+m.specialty+N'%' AND k.ten_phong COLLATE Vietnamese_CI_AS LIKE N'%'+m.specialty+N'%';
IF @@ROWCOUNT<>14 THROW 51202,'Unexpected service mapping',1;
UPDATE g SET id_phong=m.dest FROM dbo.dich_vu_gia g JOIN @move m ON m.serviceId=g.id_dich_vu
WHERE g.id_phong=m.src AND g.hoat_dong=1;
DECLARE @prices int=@@ROWCOUNT;
UPDATE d SET id_phong=m.dest FROM dbo.dich_vu d JOIN @move m ON m.serviceId=d.id
WHERE d.id_phong=m.src;
DECLARE @moved int=@@ROWCOUNT;

UPDATE p SET hoat_dong=0 FROM dbo.phong_kham p JOIN @rooms r ON r.oldId=p.id
WHERE ISNULL(p.hoat_dong,1)=1;
SET @disabled=@@ROWCOUNT;
IF EXISTS (SELECT 1 FROM dbo.phong_kham WHERE ISNULL(hoat_dong,1)=1
           GROUP BY id_khu_tiep_don,LOWER(TRIM(ten_phong)) HAVING COUNT(*)>1)
    THROW 51203,'Duplicate active room names remain',1;
IF EXISTS (SELECT 1 FROM dbo.phong_kham p JOIN @rooms r ON r.keepId=p.id
    WHERE NOT EXISTS (SELECT 1 FROM dbo.dich_vu d JOIN dbo.dich_vu_gia g ON g.id_dich_vu=d.id AND g.id_phong=p.id
     WHERE d.id_phong=p.id AND d.hoat_dong=1 AND g.hoat_dong=1 AND g.ngay_ap_dung<=GETDATE()
     AND (g.ngay_het_han IS NULL OR g.ngay_het_han>=CONVERT(date,GETDATE()))))
    THROW 51204,'Kept room without a current price',1;
COMMIT;

SELECT @enabled phong_kham_enabled,@disabled phong_kham_disabled,(SELECT COUNT(*) FROM @visits) lan_kham,
       @appointments dat_lich,(SELECT COUNT(*) FROM @assigned) bac_si_phong_added,
       @removed bac_si_phong_removed,@moved dich_vu,@prices dich_vu_gia;
SELECT k.ma_phong kept,STRING_AGG(o.ma_phong,', ') retired,
       (SELECT COUNT(*) FROM @visits v WHERE v.dest=k.id) visits_moved,
       (SELECT COUNT(*) FROM @assigned a WHERE a.dest=k.id) doctors_added
FROM @rooms r JOIN dbo.phong_kham o ON o.id=r.oldId JOIN dbo.phong_kham k ON k.id=r.keepId
GROUP BY k.id,k.ma_phong;
SELECT COUNT(*) duplicate_groups FROM (
    SELECT 1 AS n FROM dbo.phong_kham WHERE ISNULL(hoat_dong,1)=1
    GROUP BY id_khu_tiep_don,LOWER(TRIM(ten_phong)) HAVING COUNT(*)>1
) groups_remaining;
