-- Chỉ chạy trên bản sao dành cho khách: xóa thông tin liên hệ thật, khóa tài khoản ngoài danh sách, dọn hàng đợi cũ.
SET QUOTED_IDENTIFIER ON;
SET XACT_ABORT ON;
SET NOCOUNT ON;
IF DB_NAME()<>N'DACN_KHACH' THROW 52001,'This script only runs on DACN_KHACH',1;
BEGIN TRANSACTION;

UPDATE dbo.benh_nhan SET cccd=NULL,email=NULL,dia_chi_duong=NULL,ghi_chu_dinh_danh=NULL,
    nguoi_lien_he_khan_cap=NULL,sdt_lien_he_khan_cap=NULL,quan_he_lien_he_khan_cap=NULL,
    nguoi_giam_ho=NULL,sdt_giam_ho=NULL,quan_he_giam_ho=NULL,
    so_dien_thoai=CASE WHEN so_dien_thoai IS NULL THEN NULL ELSE '098'+RIGHT('0000000'+CAST(id AS varchar(20)),7) END;
-- Tên gõ thử, tên có thể là người thật và tên lỗi bảng mã.
UPDATE dbo.benh_nhan SET ho_ten=N'Bệnh nhân mẫu '+CAST(id AS nvarchar(20))
WHERE (ma_bn LIKE 'BN[-2]%' AND ma_bn NOT LIKE 'BN-BC26-%' AND ho_ten NOT LIKE N'Mẫu - %')
   OR CHARINDEX(NCHAR(196),ho_ten COLLATE Latin1_General_100_BIN2)>0
   OR CHARINDEX(NCHAR(225)+NCHAR(186),ho_ten COLLATE Latin1_General_100_BIN2)>0
   OR CHARINDEX(NCHAR(225)+NCHAR(187),ho_ten COLLATE Latin1_General_100_BIN2)>0;
UPDATE dbo.doan_kham SET ma_so_thue=NULL,nguoi_lien_he=NULL,sdt_lien_he=NULL,email_lien_he=NULL;
UPDATE dbo.nguoi_dung SET cccd=NULL,so_dien_thoai=NULL,email=NULL,anh_dai_dien=NULL,so_lan_sai=0,
    hoat_dong=CASE WHEN id IN (5,6,8,10005) THEN 1 ELSE 0 END;
UPDATE dbo.nguoi_dung SET ho_ten=N'Tài khoản đã khóa',mat_khau='',salt='' WHERE id NOT IN (5,6,8,10005)
    AND id IN (SELECT r.id_nguoi_dung FROM dbo.nguoi_dung_vai_tro r JOIN dbo.vai_tro v ON v.id=r.id_vai_tro WHERE v.ten='ADMIN');

DELETE FROM dbo.google_sheet_sync_config;
DELETE FROM dbo.support_requests;
DELETE FROM dbo.system_notifications;
DELETE FROM dbo.lich_su_dang_nhap;
DELETE FROM dbo.permission_audit_logs;
DELETE FROM dbo.kham_benh_audit_logs;
DELETE FROM dbo.tiepdon_trangthai_logs;

-- Lượt còn mở từ các lần chạy thử: đóng lại để hàng đợi của khách chỉ có ca mẫu.
UPDATE dbo.lan_kham SET trang_thai='DA_HUY' WHERE trang_thai NOT IN ('DA_KHAM','DA_HUY');
UPDATE dbo.ho_so_benh_an SET trang_thai='DA_HUY' WHERE trang_thai NOT IN ('DA_DONG','DA_KHAM','DA_HUY','HUY');
UPDATE dbo.chi_dinh_dvkt SET trang_thai='canceled' WHERE trang_thai IN ('pending','processing','done');
UPDATE dbo.hoa_don SET trang_thai='HUY' WHERE trang_thai NOT IN ('DA_THANH_TOAN','HUY');

IF NOT EXISTS(SELECT 1 FROM dbo.bac_si_phong WHERE id_bac_si=5 AND id_phong=2) THROW 52002,'Doctor room missing',1;

-- Máy chủ thuê có thể đặt ở nước khác: giờ mặc định của database vẫn phải là giờ Việt Nam.
DECLARE @sql nvarchar(max)=N'';
SELECT @sql+=N'ALTER TABLE dbo.'+QUOTENAME(OBJECT_NAME(parent_object_id))+N' DROP CONSTRAINT '+QUOTENAME(name)
    +N';ALTER TABLE dbo.'+QUOTENAME(OBJECT_NAME(parent_object_id))+N' ADD CONSTRAINT '+QUOTENAME(name)+N' DEFAULT '
    +REPLACE(definition,'getdate()','CONVERT([datetime],sysdatetimeoffset() AT TIME ZONE ''SE Asia Standard Time'')')
    +N' FOR '+QUOTENAME(COL_NAME(parent_object_id,parent_column_id))+N';'
FROM sys.default_constraints WHERE definition LIKE '%getdate()%';
EXEC sys.sp_executesql @sql;
COMMIT;
GO
