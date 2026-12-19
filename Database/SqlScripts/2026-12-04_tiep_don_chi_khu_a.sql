:ON ERROR EXIT
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;

IF DB_NAME() <> 'DACN' AND DB_NAME() NOT LIKE 'DACN[_]COPY[_]%'
    THROW 51201, N'Chọn DACN hoặc bản sao DACN_COPY_* để cập nhật khu tiếp đón.', 1;

BEGIN TRANSACTION;

DECLARE @idKhuA int = (
    SELECT id FROM dbo.khu_tiep_don WHERE ma_khu = 'KHU_A' AND hoat_dong = 1
);

IF @idKhuA IS NULL OR NOT EXISTS (
    SELECT 1 FROM dbo.quay_tiep_don WHERE id_khu_tiep_don = @idKhuA AND hoat_dong = 1
)
    THROW 51202, N'Khu A cần có ít nhất một quầy tiếp đón đang hoạt động.', 1;

IF EXISTS (
    SELECT 1 FROM dbo.khu_tiep_don
    WHERE hoat_dong = 1 AND ma_khu NOT IN ('KHU_A', 'KHU_B', 'KHU_C', 'KHU_D', 'CAP_CUU')
)
    THROW 51203, N'Có khu đang hoạt động ngoài danh mục dự kiến.', 1;

IF EXISTS (
    SELECT 1 FROM dbo.phong_kham p JOIN dbo.khu_tiep_don k ON k.id = p.id_khu_tiep_don
    WHERE p.hoat_dong = 1 AND k.ma_khu IN ('KHU_B', 'KHU_C', 'KHU_D', 'CAP_CUU')
) OR EXISTS (
    SELECT 1 FROM dbo.phong_thuc_hien p JOIN dbo.khu_tiep_don k ON k.id = p.id_khu_tiep_don
    WHERE p.hoat_dong = 1 AND k.ma_khu IN ('KHU_B', 'KHU_C', 'KHU_D', 'CAP_CUU')
) OR EXISTS (
    SELECT 1 FROM dbo.nguoi_dung_khu a JOIN dbo.khu_tiep_don k ON k.id = a.id_khu_tiep_don
    WHERE a.hoat_dong = 1 AND k.ma_khu IN ('KHU_B', 'KHU_C', 'KHU_D', 'CAP_CUU')
)
    THROW 51204, N'Có phòng hoặc phân công đang hoạt động ở khu cần ngừng tiếp đón.', 1;

-- Retain area and counter keys for existing encounters and receipts.
UPDATE dbo.khu_tiep_don
SET hoat_dong = 0
WHERE ma_khu IN ('KHU_B', 'KHU_C', 'KHU_D', 'CAP_CUU') AND hoat_dong = 1;

SELECT DB_NAME() AS csdl, @@ROWCOUNT AS so_khu_vua_ngung;

IF (SELECT COUNT(*) FROM dbo.khu_tiep_don WHERE hoat_dong = 1) <> 1
    THROW 51205, N'Danh sách tiếp đón phải chỉ còn Khu A đang hoạt động.', 1;

COMMIT TRANSACTION;

SELECT k.ma_khu, q.ma_quay, q.ten_quay
FROM dbo.khu_tiep_don k
JOIN dbo.quay_tiep_don q ON q.id_khu_tiep_don = k.id
WHERE k.hoat_dong = 1 AND q.hoat_dong = 1
ORDER BY q.thu_tu, q.ma_quay;
