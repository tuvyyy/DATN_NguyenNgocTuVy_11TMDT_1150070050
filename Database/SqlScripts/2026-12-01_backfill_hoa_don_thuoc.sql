SET NOCOUNT ON;
SET XACT_ABORT ON;
DECLARE @Apply bit = 0;
IF @Apply = 1 AND DB_NAME() NOT LIKE 'DACN[_]E2E[_]%' AND DB_NAME() NOT LIKE 'DACN[_]COPY[_]%'
    THROW 51000, N'Chỉ bật ghi trên cơ sở dữ liệu kiểm thử hoặc bản sao đã xác minh.', 1;

SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
BEGIN TRANSACTION;
SELECT h.id AS invoice_id, MIN(dt.id_lan_kham) AS visit_id, MIN(dt.id) AS prescription_id
INTO #Candidate
FROM dbo.hoa_don h
JOIN dbo.chi_tiet_hoa_don ct ON ct.id_hoa_don = h.id
LEFT JOIN dbo.chi_tiet_don_thuoc cd ON cd.id = ct.id_tham_chieu AND ct.loai_tham_chieu = 'THUOC'
LEFT JOIN dbo.don_thuoc dt ON dt.id = cd.id_don_thuoc AND dt.id_benh_nhan = h.id_benh_nhan
LEFT JOIN dbo.lan_kham lk ON lk.id = dt.id_lan_kham AND lk.id_benh_nhan = h.id_benh_nhan
WHERE h.loai_hoa_don = 'THUOC' AND h.id_lan_kham IS NULL AND h.id_benh_nhan IS NOT NULL
  AND h.trang_thai NOT IN ('HUY', 'DA_HUY', 'CANCELED', 'CANCELLED')
GROUP BY h.id HAVING COUNT(DISTINCT dt.id) = 1 AND COUNT(lk.id) = COUNT(*)
  AND COUNT(DISTINCT cd.id) = COUNT(*);

DELETE c FROM #Candidate c WHERE EXISTS (
    SELECT 1 FROM dbo.hoa_don h JOIN dbo.chi_tiet_hoa_don ct ON ct.id_hoa_don = h.id
    JOIN dbo.chi_tiet_don_thuoc cd ON cd.id = ct.id_tham_chieu AND ct.loai_tham_chieu = 'THUOC'
    WHERE cd.id_don_thuoc = c.prescription_id AND h.id <> c.invoice_id AND h.loai_hoa_don = 'THUOC'
          AND h.trang_thai NOT IN ('HUY', 'DA_HUY', 'CANCELED', 'CANCELLED'));

SELECT h.id AS invoice_id, c.visit_id, c.prescription_id,
       CASE WHEN c.invoice_id IS NULL THEN N'Cần đối soát' ELSE N'Đủ điều kiện' END AS ket_qua
FROM dbo.hoa_don h LEFT JOIN #Candidate c ON c.invoice_id = h.id
WHERE h.loai_hoa_don = 'THUOC' AND h.id_lan_kham IS NULL;

IF @Apply = 1
BEGIN
    UPDATE h SET id_lan_kham = c.visit_id
    FROM dbo.hoa_don h JOIN #Candidate c ON c.invoice_id = h.id
    WHERE h.id_lan_kham IS NULL;
END;
DROP TABLE #Candidate;
COMMIT TRANSACTION;
