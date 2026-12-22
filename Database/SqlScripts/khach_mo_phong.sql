-- Chỉ chạy trên bản khách, chạy lại nhiều lần được. Không dùng GO vì lệnh ket-noi gửi cả file một lần.
SET XACT_ABORT ON;
SET NOCOUNT ON;
IF DB_NAME()=N'DACN' THROW 52001,'This script only runs on the guest copy',1;
IF EXISTS(SELECT 1 FROM dbo.nguoi_dung WHERE hoat_dong=1 AND id NOT IN (4,5,6,8,10005)) THROW 52004,'Not a cleaned guest copy',1;
BEGIN TRANSACTION;
-- Các bác sĩ khác đã khóa, nên bác sĩ mẫu nhận mọi phòng đang mở: khách tiếp đón vào phòng nào cũng khám tiếp được.
INSERT dbo.bac_si_phong(id_bac_si,id_phong)
SELECT 5,p.id FROM dbo.phong_kham p WHERE p.hoat_dong=1
AND NOT EXISTS(SELECT 1 FROM dbo.bac_si_phong WHERE id_bac_si=5 AND id_phong=p.id);
-- Nội soi chưa gán phòng thực hiện; xét nghiệm gõ thử chưa có giá thì ẩn đi.
INSERT dbo.dvkt_phong(id_dvkt,id_phong)
SELECT d.id,r.id FROM dbo.dvkt d CROSS JOIN dbo.phong_thuc_hien r
WHERE d.ma_dvkt IN ('CDHA-NOISOI-DD','CDHA-NOISOI-DT') AND r.ten_phong=N'Phòng Nội soi'
AND NOT EXISTS(SELECT 1 FROM dbo.dvkt_phong WHERE id_dvkt=d.id);
UPDATE d SET hoat_dong=0 FROM dbo.dvkt d WHERE d.hoat_dong=1 AND NOT EXISTS(SELECT 1 FROM dbo.dvkt_gia WHERE id_dvkt=d.id);
IF EXISTS(SELECT 1 FROM dbo.dvkt d WHERE d.hoat_dong=1 AND NOT EXISTS(SELECT 1 FROM dbo.dvkt_phong WHERE id_dvkt=d.id))
    THROW 52003,'Active service without a room',1;
-- Quản trị viên cho khách: dùng chung mật khẩu mẫu với doctor1. API bản khách chỉ cho tài khoản này xem.
UPDATE a SET hoat_dong=1,ho_ten=N'Quản trị viên',mat_khau=d.mat_khau,salt=d.salt,so_lan_sai=0
FROM dbo.nguoi_dung a CROSS JOIN dbo.nguoi_dung d WHERE a.id=4 AND a.ten_dang_nhap='admin@example.com' AND d.id=5;
IF @@ROWCOUNT<>1 THROW 52005,'Missing guest admin',1;
COMMIT;
