-- 26 thuốc TH005..TH030 bị gán lệch nhóm (ví dụ Ibuprofen nằm ở "Kháng sinh", Metformin ở "Si rô").
-- Gán lại theo mã thuốc và tên nhóm; chỉ sửa dòng đang giữ đúng nhóm sai ban đầu, nên chạy lại vẫn an toàn.
-- Ba thuốc giảm đau mạnh (TH022..TH024) xếp vào "Thuốc giảm đau", không phải "Thuốc thần kinh".
SET XACT_ABORT ON;
SET NOCOUNT ON;
BEGIN TRANSACTION;
DECLARE @map TABLE(tu varchar(10), den varchar(10), nhom_sai nvarchar(100), nhom_dung nvarchar(100));
INSERT @map VALUES
    ('TH005','TH008',N'Kháng sinh',       N'Thuốc giảm đau'),
    ('TH009','TH012',N'Giảm đau',         N'Thuốc kháng sinh'),
    ('TH013','TH015',N'Si rô',            N'Thuốc tiểu đường'),
    ('TH016','TH018',N'Thuốc giảm đau',   N'Thuốc tim mạch'),
    ('TH019','TH021',N'Thuốc kháng sinh', N'Thuốc dạ dày'),
    ('TH022','TH024',N'Thuốc tiểu đường', N'Thuốc giảm đau'),
    ('TH025','TH027',N'Thuốc tim mạch',   N'Thuốc dị ứng'),
    ('TH028','TH030',N'Thuốc dạ dày',     N'Thực phẩm bổ sung');
IF EXISTS(SELECT 1 FROM @map m WHERE (SELECT COUNT(*) FROM dbo.nhom_thuoc n WHERE n.ten=m.nhom_dung)<>1)
    THROW 50001,N'Thiếu hoặc trùng nhóm thuốc đích.',1;
UPDATE t SET id_nhom=dung.id
FROM dbo.thuoc t
JOIN @map m ON t.ma BETWEEN m.tu AND m.den AND LEN(t.ma)=5
JOIN dbo.nhom_thuoc sai ON sai.id=t.id_nhom AND sai.ten=m.nhom_sai
JOIN dbo.nhom_thuoc dung ON dung.ten=m.nhom_dung;
PRINT CONCAT(N'Số thuốc đã sửa: ',@@ROWCOUNT);
COMMIT;
SELECT t.ma,t.ten,n.ten AS nhom FROM dbo.thuoc t JOIN dbo.nhom_thuoc n ON n.id=t.id_nhom ORDER BY t.ma;
