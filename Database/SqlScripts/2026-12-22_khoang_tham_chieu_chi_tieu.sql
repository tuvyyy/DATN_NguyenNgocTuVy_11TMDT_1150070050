-- Điền cận dưới, cận trên của chỉ tiêu xét nghiệm từ khoảng tham chiếu dạng chữ (ví dụ "4.0 - 10.0").
-- Thiếu hai cột này thì màn nhập kết quả không hiện khoảng tham chiếu và không đánh giá được Cao/Thấp.
-- Chỉ sửa dòng đang trống cả hai cận. Chạy lại nhiều lần không đổi kết quả.
SET NOCOUNT ON;
SET XACT_ABORT ON;

UPDATE c
SET gioi_han_thap = r.thap, gioi_han_cao = r.cao
FROM dvkt_chi_tieu c
CROSS APPLY (SELECT CHARINDEX(' - ', c.gia_tri_tham_chieu) AS vi_tri) p
CROSS APPLY (SELECT
    TRY_CAST(LEFT(c.gia_tri_tham_chieu, NULLIF(p.vi_tri, 0) - 1) AS float) AS thap,
    TRY_CAST(SUBSTRING(c.gia_tri_tham_chieu, NULLIF(p.vi_tri, 0) + 3, 50) AS float) AS cao) r
WHERE c.gioi_han_thap IS NULL AND c.gioi_han_cao IS NULL
  AND r.thap IS NOT NULL AND r.cao > r.thap;

PRINT CONCAT(N'Đã điền khoảng tham chiếu cho ', @@ROWCOUNT, N' chỉ tiêu.');
