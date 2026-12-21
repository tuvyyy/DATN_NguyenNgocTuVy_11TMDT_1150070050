USE [DACN];
SET QUOTED_IDENTIFIER ON;
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
BEGIN TRANSACTION;

-- Chỉ hợp nhất các cặp đã đối chiếu cùng tên và cùng khu ở DACN.
DECLARE @codes TABLE (oldCode varchar(12) PRIMARY KEY, keepCode varchar(12));
INSERT @codes VALUES
('PK001','PK02'), ('PK003','PK03'), ('PK005','PK04'), ('PK006','PK07'),
('PK007','PK10'), ('PK008','PK11'), ('PK009','PK12'), ('PK010','PK05'),
('PK06','PK05'), ('PK011','PK13'), ('PK15','PK014');

DECLARE @rooms TABLE (oldId int PRIMARY KEY, keepId int);
INSERT @rooms
SELECT o.id,k.id FROM @codes c
JOIN dbo.phong_kham o ON o.ma_phong=c.oldCode
JOIN dbo.phong_kham k ON k.ma_phong=c.keepCode
WHERE o.id_khu_tiep_don=k.id_khu_tiep_don AND k.hoat_dong=1
AND TRIM(o.ten_phong) COLLATE Vietnamese_CI_AS=TRIM(k.ten_phong);
IF @@ROWCOUNT<>11 THROW 51200,'Unexpected room mapping',1;

-- Không đổi phòng đã ghi trên lịch sử, không bỏ sót hàng chờ hoặc lịch hẹn mới.
IF EXISTS (SELECT 1 FROM dbo.lan_kham l JOIN @rooms r ON r.oldId=l.id_phong
           WHERE ISNULL(l.trang_thai,'') NOT IN ('DA_KHAM','DA_DONG','HUY','DA_HUY'))
   OR EXISTS (SELECT 1 FROM dbo.dat_lich d JOIN @rooms r ON r.oldId=d.id_phong)
    THROW 51201,'Review visits and appointments before retiring these rooms',1;

INSERT dbo.bac_si_phong(id_bac_si,id_phong)
SELECT DISTINCT b.id_bac_si,r.keepId FROM dbo.bac_si_phong b JOIN @rooms r ON b.id_phong=r.oldId
WHERE NOT EXISTS (SELECT 1 FROM dbo.bac_si_phong k WHERE k.id_bac_si=b.id_bac_si AND k.id_phong=r.keepId);
DECLARE @added int=@@ROWCOUNT;
DELETE b FROM dbo.bac_si_phong b JOIN @rooms r ON r.oldId=b.id_phong
WHERE EXISTS (SELECT 1 FROM dbo.bac_si_phong k WHERE k.id_bac_si=b.id_bac_si AND k.id_phong=r.keepId);
DECLARE @removed int=@@ROWCOUNT;

-- Dịch vụ và giá hiện hành đi cùng nhau. Một số dịch vụ gốc lệch chuyên khoa.
-- DV15 Ngoại Tiết Niệu chưa có phòng phù hợp, giữ nguyên liên kết cũ ở PK15.
DECLARE @services TABLE (code varchar(12) PRIMARY KEY, src varchar(12), dest varchar(12), specialty nvarchar(60));
INSERT @services VALUES
('DV05','PK05','PK004',N'Mắt'), ('DV06','PK06','PK05',N'Sản Phụ khoa'),
('DV13','PK13','PK14',N'Y học cổ truyền'), ('DV14','PK14','PK014',N'Dinh Dưỡng'),
('DV16','PK001','PK13',N'Nhi'), ('DV18','PK003','PK03',N'Tai Mũi Họng'),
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
IF @@ROWCOUNT<>13 THROW 51202,'Unexpected service mapping',1;
UPDATE g SET id_phong=m.dest FROM dbo.dich_vu_gia g JOIN @move m ON m.serviceId=g.id_dich_vu
WHERE g.id_phong=m.src AND g.hoat_dong=1;
DECLARE @prices int=@@ROWCOUNT;
UPDATE d SET id_phong=m.dest FROM dbo.dich_vu d JOIN @move m ON m.serviceId=d.id
WHERE d.id_phong=m.src;
DECLARE @moved int=@@ROWCOUNT;

UPDATE p SET hoat_dong=0 FROM dbo.phong_kham p JOIN @rooms r ON r.oldId=p.id
WHERE ISNULL(p.hoat_dong,1)=1;
DECLARE @retired int=@@ROWCOUNT;
IF EXISTS (SELECT 1 FROM dbo.phong_kham WHERE ISNULL(hoat_dong,1)=1
           GROUP BY id_khu_tiep_don,TRIM(ten_phong) COLLATE Vietnamese_CI_AS HAVING COUNT(*)>1)
    THROW 51203,'Duplicate active room names remain',1;
IF EXISTS (SELECT 1 FROM dbo.phong_kham p WHERE p.hoat_dong=1 AND NOT EXISTS
    (SELECT 1 FROM dbo.dich_vu d JOIN dbo.dich_vu_gia g ON g.id_dich_vu=d.id AND g.id_phong=p.id
     WHERE d.id_phong=p.id AND d.hoat_dong=1 AND g.hoat_dong=1))
    THROW 51204,'Active room without priced service',1;
COMMIT;
SELECT @retired retired,@added assignments_added,@removed redundant_assignments,@moved services,@prices prices;
