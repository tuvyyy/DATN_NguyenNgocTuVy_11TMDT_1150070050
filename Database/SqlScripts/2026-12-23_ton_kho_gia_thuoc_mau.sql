-- 26 thuốc TH005..TH031 chưa từng có tồn kho và đơn giá, nên màn kê đơn báo "Hết hàng" và đơn ra 0 đ.
-- Điền số liệu mẫu cho trình diễn. Chỉ điền ô đang NULL nên không ghi đè số thật và chạy lại vẫn an toàn.
SET XACT_ABORT ON;
SET NOCOUNT ON;
BEGIN TRANSACTION;
DECLARE @gia TABLE(ma varchar(10) PRIMARY KEY, don_gia decimal(18,2));
INSERT @gia VALUES
    ('TH005',1000),('TH006',1500),('TH007',2500),('TH008',3000),('TH009',4500),('TH010',8000),
    ('TH011',5000),('TH012',9000),('TH013',2000),('TH014',3000),('TH015',900),('TH016',4000),
    ('TH017',2000),('TH018',2500),('TH019',3000),('TH020',2500),('TH021',9000),('TH022',4000),
    ('TH023',5000),('TH025',1500),('TH026',2000),('TH027',6000),('TH028',2500),('TH029',2000),
    ('TH030',3500),('TH031',3000);
UPDATE t SET so_luong_ton=COALESCE(t.so_luong_ton,500), don_gia=COALESCE(t.don_gia,g.don_gia)
FROM dbo.thuoc t JOIN @gia g ON g.ma=t.ma
WHERE t.hoat_dong=1 AND (t.so_luong_ton IS NULL OR t.don_gia IS NULL);
PRINT CONCAT('Updated ',@@ROWCOUNT);
COMMIT;
