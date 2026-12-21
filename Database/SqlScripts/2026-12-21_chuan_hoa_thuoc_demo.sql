USE [DACN];
SET QUOTED_IDENTIFIER ON;
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
BEGIN TRANSACTION;
-- Phạm vi là danh mục mẫu của DACN. Không suy đoán thuốc mới từ tên gần giống.
-- Ngưỡng cảnh báo mô phỏng theo đơn vị/ngày, không phải hướng dẫn điều trị.
-- 0 tắt kiểm tra liều cố định cho insulin và morphin tiêm.
DECLARE @drugs TABLE (
    id bigint PRIMARY KEY, ten nvarchar(150), inn nvarchar(200), strength nvarchar(50),
    description nvarchar(500), daily int, note nvarchar(255)
);
INSERT @drugs VALUES
(1,N'Paracetamol 500mg',N'Paracetamol',N'500 mg',N'Giảm đau, hạ sốt',8,NULL),
(2,N'Amoxicillin 500mg',N'Amoxicillin',N'500 mg',N'Kháng sinh nhóm penicillin',3,NULL),
(3,N'Vitamin C 100mg',N'Acid ascorbic',N'100 mg',N'Bổ sung vitamin C',10,NULL),
(4,N'Omeprazol 20mg',N'Omeprazole',N'20 mg',N'Ức chế bơm proton, giảm tiết acid dạ dày',2,NULL),
(8,N'Paracetamol',N'Paracetamol',N'500 mg',N'Giảm đau, hạ sốt',8,N'Quy cách giả lập 500 mg'),
(9,N'Aspirin 500mg',N'Acetylsalicylic acid',N'500 mg',N'Giảm đau, hạ sốt',6,NULL),
(10,N'Ibuprofen 400mg',N'Ibuprofen',N'400 mg',N'Giảm đau, chống viêm không steroid',3,NULL),
(11,N'Naproxen 250mg',N'Naproxen',N'250 mg',N'Giảm đau, chống viêm không steroid',4,NULL),
(12,N'Amoxicillin 500mg',N'Amoxicillin',N'500 mg',N'Kháng sinh nhóm penicillin',3,NULL),
(13,N'Cefuroxime 250mg',N'Cefuroxime',N'250 mg',N'Kháng sinh nhóm cephalosporin',4,NULL),
(14,N'Ciprofloxacin 500mg',N'Ciprofloxacin',N'500 mg',N'Kháng sinh nhóm fluoroquinolone',2,NULL),
(15,N'Azithromycin 250mg',N'Azithromycin',N'250 mg',N'Kháng sinh nhóm macrolide',2,NULL),
(16,N'Metformin 500mg',N'Metformin',N'500 mg',N'Thuốc uống điều trị đái tháo đường típ 2',4,NULL),
(17,N'Gliclazide 80mg',N'Gliclazide',N'80 mg',N'Thuốc uống hạ đường huyết nhóm sulfonylurea',4,NULL),
(18,N'Insulin 100UI/ml',N'Insulin human',N'100 IU/mL',N'Insulin tiêm hạ đường huyết, quy cách giả lập',0,N'Cá thể hóa theo IU, không tính theo viên'),
(19,N'Losartan 50mg',N'Losartan',N'50 mg',N'Thuốc hạ huyết áp nhóm đối kháng thụ thể angiotensin II',2,NULL),
(20,N'Amlodipine 5mg',N'Amlodipine',N'5 mg',N'Thuốc hạ huyết áp nhóm chẹn kênh calci',2,NULL),
(21,N'Enalapril 10mg',N'Enalapril',N'10 mg',N'Thuốc hạ huyết áp nhóm ức chế men chuyển',4,NULL),
(22,N'Omeprazole 20mg',N'Omeprazole',N'20 mg',N'Ức chế bơm proton, giảm tiết acid dạ dày',2,NULL),
(23,N'Ranitidine 150mg',N'Ranitidine',N'150 mg',N'Đối kháng thụ thể H2, giảm tiết acid dạ dày',2,NULL),
(24,N'Esomeprazole 40mg',N'Esomeprazole',N'40 mg',N'Ức chế bơm proton, giảm tiết acid dạ dày',1,NULL),
(25,N'Paracetamol-Codein',N'Paracetamol + Codeine',N'500 mg + 30 mg',N'Giảm đau phối hợp có opioid',8,N'Quy cách giả lập 500 mg + 30 mg'),
(26,N'Tramadol 50mg',N'Tramadol',N'50 mg',N'Giảm đau nhóm opioid',8,NULL),
(27,N'Morphin Sulphat 10mg/ml',N'Morphine',N'10 mg/mL',N'Giảm đau nhóm opioid',0,N'Thuốc ngừng hoạt động, không áp dụng ngưỡng theo viên'),
(28,N'Cetirizine 10mg',N'Cetirizine',N'10 mg',N'Kháng histamin H1, giảm triệu chứng dị ứng',1,NULL),
(29,N'Loratadine 10mg',N'Loratadine',N'10 mg',N'Kháng histamin H1, giảm triệu chứng dị ứng',1,NULL),
(30,N'Fexofenadine 180mg',N'Fexofenadine',N'180 mg',N'Kháng histamin H1, giảm triệu chứng dị ứng',1,NULL),
(31,N'Vitamin C 500mg',N'Acid ascorbic',N'500 mg',N'Bổ sung vitamin C',2,NULL),
(32,N'Vitamin B1-B6-B12',N'Thiamine + Pyridoxine + Cyanocobalamin',N'10 mg + 5 mg + 5 µg',N'Bổ sung vitamin nhóm B',1,N'Quy cách giả lập B1, B6, B12'),
(33,N'Calcium D3',N'Calcium carbonate + Colecalciferol',N'500 mg Ca + 400 IU D3',N'Bổ sung calci và vitamin D3',2,N'Quy cách giả lập theo calci nguyên tố'),
(34,N'Vitamin D3',N'Colecalciferol',N'1000 IU',N'Bổ sung vitamin D3',1,N'Quy cách giả lập 1000 IU'),
(35,N'Penicillin',N'Phenoxymethylpenicillin',N'500 mg',N'Kháng sinh nhóm penicillin',4,N'Giả định Penicillin V đường uống'),
(36,N'Ibuprofen',N'Ibuprofen',N'200 mg',N'Giảm đau, chống viêm không steroid',6,NULL),
(37,N'Aspirin',N'Acetylsalicylic acid',N'500 mg',N'Giảm đau, hạ sốt',6,NULL),
(38,N'Ceftriaxone',N'Ceftriaxone',N'1 g',N'Kháng sinh nhóm cephalosporin',2,NULL);

IF EXISTS (SELECT 1 FROM @drugs d WHERE NOT EXISTS
    (SELECT 1 FROM dbo.thuoc t WHERE t.id=d.id AND t.ten=d.ten))
    THROW 51100,'Unexpected DACN drug IDs or names. Review mapping.',1;

DECLARE @counts TABLE (tbl sysname PRIMARY KEY, removed int, updated int, added int);
DECLARE @del int, @upd int;
UPDATE t SET hoat_chat=d.inn, ham_luong=d.strength, mo_ta=d.description,
    don_vi=CASE WHEN d.id=18 THEN N'IU' ELSE t.don_vi END
FROM dbo.thuoc t JOIN @drugs d ON d.id=t.id
WHERE EXISTS (SELECT t.hoat_chat,t.ham_luong,t.mo_ta EXCEPT SELECT d.inn,d.strength,d.description)
   OR (d.id=18 AND ISNULL(t.don_vi,N'')<>N'IU');
INSERT @counts VALUES ('thuoc',0,@@ROWCOUNT,0);

UPDATE @drugs SET note=N'Ngưỡng demo. '+COALESCE(note,ten);
;WITH ranked AS (
    SELECT id, ROW_NUMBER() OVER(PARTITION BY id_thuoc ORDER BY id) AS rn
    FROM dbo.thuoc_lieu_chuan WHERE id_thuoc IN (SELECT id FROM @drugs)
)
DELETE FROM ranked WHERE rn>1;
SET @del=@@ROWCOUNT;
UPDATE l SET lieu_toi_da_ngay=d.daily, ghi_chu=d.note
FROM dbo.thuoc_lieu_chuan l JOIN @drugs d ON d.id=l.id_thuoc
WHERE l.lieu_toi_da_ngay<>d.daily OR ISNULL(l.ghi_chu,N'')<>d.note;
SET @upd=@@ROWCOUNT;
INSERT dbo.thuoc_lieu_chuan(id_thuoc,lieu_toi_da_ngay,ghi_chu)
SELECT id,daily,note FROM @drugs d WHERE NOT EXISTS
    (SELECT 1 FROM dbo.thuoc_lieu_chuan WHERE id_thuoc=d.id);
INSERT @counts VALUES ('thuoc_lieu_chuan',@del,@upd,@@ROWCOUNT);

-- Cặp không phân biệt thứ tự. Chỉ loại các cặp mẫu sai đã rà soát.
DECLARE @pairs TABLE(a bigint,b bigint, severity int, warning nvarchar(500), PRIMARY KEY(a,b));
INSERT @pairs VALUES
(14,15,3,N'Ciprofloxacin và azithromycin đều có thể kéo dài QT, tăng nguy cơ loạn nhịp. Tránh phối hợp.'),
(14,33,2,N'Canxi trong Calcium D3 làm giảm hấp thu ciprofloxacin. Uống ciprofloxacin ít nhất 2 giờ trước hoặc 6 giờ sau Calcium D3.'),
(16,17,2,N'Phối hợp metformin với gliclazide có thể gây hạ đường huyết. Theo dõi đường huyết.'),
(17,18,2,N'Gliclazide và insulin làm tăng nguy cơ hạ đường huyết khi phối hợp.'),
(20,21,1,N'Amlodipine và enalapril có tác dụng hạ huyết áp cộng hợp. Theo dõi huyết áp.');
;WITH ranked AS (
    SELECT id,ROW_NUMBER() OVER(PARTITION BY
        CASE WHEN id_thuoc_1<id_thuoc_2 THEN id_thuoc_1 ELSE id_thuoc_2 END,
        CASE WHEN id_thuoc_1<id_thuoc_2 THEN id_thuoc_2 ELSE id_thuoc_1 END
        ORDER BY muc_do DESC,id) rn FROM dbo.tuong_tac_thuoc
)
DELETE FROM ranked WHERE rn>1;
SET @del=@@ROWCOUNT;
DELETE t FROM dbo.tuong_tac_thuoc t
JOIN (VALUES (10,12),(2,10),(15,16),(24,25),(11,23),(23,25),(3,29),(30,31),
             (4,20),(14,19),(1,2),(11,12),(28,31)) bad(a,b)
ON (t.id_thuoc_1=bad.a AND t.id_thuoc_2=bad.b) OR (t.id_thuoc_1=bad.b AND t.id_thuoc_2=bad.a);
SET @del=@del+@@ROWCOUNT;
UPDATE t SET muc_do=p.severity,canh_bao=p.warning
FROM dbo.tuong_tac_thuoc t JOIN @pairs p
ON (t.id_thuoc_1=p.a AND t.id_thuoc_2=p.b) OR (t.id_thuoc_1=p.b AND t.id_thuoc_2=p.a)
WHERE t.muc_do<>p.severity OR ISNULL(t.canh_bao,N'')<>p.warning;
SET @upd=@@ROWCOUNT;
INSERT dbo.tuong_tac_thuoc(id_thuoc_1,id_thuoc_2,muc_do,canh_bao)
SELECT a,b,severity,warning FROM @pairs p WHERE NOT EXISTS
    (SELECT 1 FROM dbo.tuong_tac_thuoc WHERE (id_thuoc_1=p.a AND id_thuoc_2=p.b) OR (id_thuoc_1=p.b AND id_thuoc_2=p.a));
INSERT @counts VALUES ('tuong_tac_thuoc',@del,@upd,@@ROWCOUNT);

-- Một mã bệnh có nhiều ID. Mỗi ID phải được kiểm tra độc lập.
DECLARE @rules TABLE(code varchar(10),drug bigint,warning nvarchar(500),PRIMARY KEY(code,drug));
INSERT @rules VALUES
('B003',10,N'Ibuprofen làm tăng nguy cơ xuất huyết khi có loét dạ dày tá tràng.'),
('B003',36,N'Ibuprofen làm tăng nguy cơ xuất huyết khi có loét dạ dày tá tràng.'),
('B003',9,N'Aspirin làm tăng nguy cơ xuất huyết khi có loét dạ dày tá tràng.'),
('B003',37,N'Aspirin làm tăng nguy cơ xuất huyết khi có loét dạ dày tá tràng.'),
('B005',16,N'Quy tắc demo B005. Metformin chống chỉ định khi eGFR dưới 30 mL/phút/1,73 m².'),
('B004',25,N'Quy tắc demo B004. Codeine chống chỉ định trong hen cấp hoặc nặng nếu thiếu giám sát hoặc phương tiện hồi sức.');
;WITH ranked AS (
    SELECT id,ROW_NUMBER() OVER(PARTITION BY id_benh,id_thuoc ORDER BY id) rn FROM dbo.chong_chi_dinh_benh_thuoc
)
DELETE FROM ranked WHERE rn>1;
SET @del=@@ROWCOUNT;
DELETE c FROM dbo.chong_chi_dinh_benh_thuoc c JOIN dbo.benh b ON b.id=c.id_benh
WHERE (b.ma='B001' AND c.id_thuoc IN (17,18)) OR (b.ma='B002' AND c.id_thuoc=15)
   OR (b.ma='B005' AND c.id_thuoc IN (4,22));
SET @del=@del+@@ROWCOUNT;
UPDATE c SET canh_bao=r.warning, ghi_chu=r.warning
FROM dbo.chong_chi_dinh_benh_thuoc c JOIN dbo.benh b ON b.id=c.id_benh
JOIN @rules r ON r.code=b.ma AND r.drug=c.id_thuoc
WHERE ISNULL(c.canh_bao,N'')<>r.warning OR ISNULL(c.ghi_chu,N'')<>r.warning;
SET @upd=@@ROWCOUNT;
INSERT dbo.chong_chi_dinh_benh_thuoc(id_benh,id_thuoc,canh_bao,ghi_chu)
SELECT b.id,r.drug,r.warning,r.warning FROM @rules r JOIN dbo.benh b ON b.ma=r.code
WHERE NOT EXISTS (SELECT 1 FROM dbo.chong_chi_dinh_benh_thuoc WHERE id_benh=b.id AND id_thuoc=r.drug);
INSERT @counts VALUES ('chong_chi_dinh_benh_thuoc',@del,@upd,@@ROWCOUNT);
COMMIT;
SELECT * FROM @counts ORDER BY tbl;
