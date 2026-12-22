-- Các cột varchar làm mất dấu tiếng Việt (ví dụ ghi chú đơn thuốc "U?ng thu?c").
-- Chỉ đổi cột còn là varchar sang nvarchar cùng độ dài, chạy lại nhiều lần vẫn an toàn.
-- Không dùng lại 2026-12-01_lan_kham_unicode.sql trên DACN: script đó thu ngắn chan_doan_cuoi và huong_xu_tri.
-- Nội dung đã lưu mất dấu từ trước không tự khôi phục được.
SET XACT_ABORT ON;
SET NOCOUNT ON;
BEGIN TRANSACTION;
DECLARE @sql nvarchar(max)=N'';
SELECT @sql+=N'ALTER TABLE dbo.'+QUOTENAME(t.name)+N' ALTER COLUMN '+QUOTENAME(c.name)
    +N' nvarchar('+CAST(c.max_length AS nvarchar(10))+N') COLLATE '+c.collation_name
    +CASE WHEN c.is_nullable=1 THEN N' NULL;' ELSE N' NOT NULL;' END
FROM sys.columns c JOIN sys.tables t ON t.object_id=c.object_id
WHERE SCHEMA_NAME(t.schema_id)='dbo' AND TYPE_NAME(c.system_type_id)='varchar' AND c.max_length>0
AND (t.name+'.'+c.name) IN ('don_thuoc.ghi_chu','hoa_don.ghi_chu','dat_lich.ghi_chu',
    'lan_kham.ly_do','lan_kham.chan_doan_so_bo','ho_so_benh_an.chan_doan');
EXEC sys.sp_executesql @sql;
COMMIT;
SELECT OBJECT_NAME(object_id) AS bang,name AS cot,TYPE_NAME(system_type_id) AS kieu,max_length/2 AS do_dai
FROM sys.columns WHERE (OBJECT_NAME(object_id)+'.'+name) IN ('don_thuoc.ghi_chu','hoa_don.ghi_chu','dat_lich.ghi_chu',
    'lan_kham.ly_do','lan_kham.chan_doan_so_bo','ho_so_benh_an.chan_doan') AND OBJECTPROPERTY(object_id,'IsUserTable')=1;
