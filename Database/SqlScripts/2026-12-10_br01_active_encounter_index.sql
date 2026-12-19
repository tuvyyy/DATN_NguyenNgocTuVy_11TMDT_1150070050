-- Apply after a verified backup. Specify the target database with sqlcmd -d.
-- Value 0 = already current. Value 1 = replaced. Value 2 = duplicate active keys require review.
SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET QUOTED_IDENTIFIER ON;
SET NUMERIC_ROUNDABORT OFF;
IF DB_NAME() IN ('master', 'model', 'msdb', 'tempdb') THROW 51000, 'Select the clinic database.', 1;
IF OBJECT_ID('dbo.ho_so_benh_an','U') IS NULL THROW 51000, 'Clinic schema not found.', 1;
IF COL_LENGTH('dbo.ho_so_benh_an', 'ngay_tao_date') IS NULL
BEGIN
    ALTER TABLE dbo.ho_so_benh_an
        ADD ngay_tao_date AS CONVERT(date, ngay_tao) PERSISTED;
END

-- Match IsActiveReceptionFlow, including the persisted aliases.
DECLARE @active nvarchar(max) = N'''MOI'',''MOI_TAO'',''CHUA_CHI_DINH'',''DA_TIEP_DON'',
    ''CHO_CHI_DINH'',''CHO_DICH_VU'',''DICH_VU_NHAP'',''CHO_THANH_TOAN'',''DA_THANH_TOAN'',
    ''CHO_CHUYEN_KHU'',''DA_NHAN_KHU_MOI'',''HUY_CHUYEN_KHU'',''CHI_DINH'',''CHO_KHAM'',
    ''DANG_KHAM'',''CHO_THUC_HIEN'',''CHO_CAN_LAM_SANG'',''CHO_KET_QUA'',''CHO_KET_LUAN''';
DECLARE @expected nvarchar(max) = N'id_benh_nhan IS NOT NULL AND ngay_tao IS NOT NULL AND trang_thai IN (' + @active + N')';
DECLARE @format nvarchar(7) = N'[]()' + NCHAR(9) + NCHAR(10) + NCHAR(13);
DECLARE @objectId int = OBJECT_ID('dbo.ho_so_benh_an');
DECLARE @indexId int, @matches bit = 0;
SELECT @indexId = i.index_id,
    @matches = CASE WHEN i.is_unique = 1 AND i.is_disabled = 0 AND i.ignore_dup_key = 0
        AND REPLACE(TRANSLATE(UPPER(i.filter_definition), @format, REPLICATE(N' ', 7)), N' ', N'')
            COLLATE Latin1_General_100_BIN2 =
            REPLACE(TRANSLATE(UPPER(@expected), @format, REPLICATE(N' ', 7)), N' ', N'') COLLATE Latin1_General_100_BIN2
        AND 2 = (SELECT COUNT(*) FROM sys.index_columns c
                 WHERE c.object_id = @objectId AND c.index_id = i.index_id AND c.key_ordinal > 0)
        AND 2 = (SELECT COUNT(*) FROM sys.index_columns c
                 WHERE c.object_id = @objectId AND c.index_id = i.index_id
                   AND ((c.key_ordinal = 1 AND COL_NAME(@objectId, c.column_id) = 'id_benh_nhan')
                     OR (c.key_ordinal = 2 AND COL_NAME(@objectId, c.column_id) = 'ngay_tao_date')))
        THEN 1 ELSE 0 END
FROM sys.indexes i
WHERE i.object_id = @objectId AND i.name = 'UX_ho_so_benh_an_bn_day_active';

DECLARE @blocked bit = 0;
DECLARE @preflight nvarchar(max) = N'SELECT @blocked = CASE WHEN EXISTS
(
    SELECT 1 FROM dbo.ho_so_benh_an
    WHERE id_benh_nhan IS NOT NULL AND ngay_tao IS NOT NULL
      AND LTRIM(RTRIM(trang_thai)) IN (' + @active + N')
    GROUP BY id_benh_nhan, ngay_tao_date HAVING COUNT(*) > 1
) THEN 1 ELSE 0 END';
EXEC sys.sp_executesql @preflight, N'@blocked bit OUTPUT', @blocked OUTPUT;

IF @blocked = 1 THROW 51001, 'Existing active duplicates. Index preserved.', 1;
ELSE IF @matches = 1
    SELECT 0 AS [Value];
ELSE
BEGIN
    DECLARE @indexSql nvarchar(max) = N'CREATE UNIQUE NONCLUSTERED INDEX UX_ho_so_benh_an_bn_day_active
        ON dbo.ho_so_benh_an(id_benh_nhan, ngay_tao_date) WHERE ' + @expected
        + N' WITH (DROP_EXISTING = ' + CASE WHEN @indexId IS NULL THEN N'OFF' ELSE N'ON' END + N');';
    EXEC sys.sp_executesql @indexSql;
    SELECT 1 AS [Value];
END
