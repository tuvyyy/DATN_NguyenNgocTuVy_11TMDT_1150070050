-- Run the preview on the intended database. Only a verified copy may use this repair mode.
SET NOCOUNT ON;
SET XACT_ABORT ON;

SELECT hs.id AS ho_so_id, hs.id_benh_nhan AS benh_nhan_id_khong_ton_tai
FROM dbo.ho_so_benh_an hs LEFT JOIN dbo.benh_nhan bn ON bn.id = hs.id_benh_nhan
WHERE hs.id_benh_nhan IS NOT NULL AND bn.id IS NULL ORDER BY hs.id;

SELECT lk.id AS luot_id, hs.id AS ho_so_id, lk.id_benh_nhan AS bn_cua_luot, hs.id_benh_nhan AS bn_cua_ho_so
FROM dbo.lan_kham lk JOIN dbo.ho_so_benh_an hs ON hs.id = lk.id_ho_so
WHERE lk.id_benh_nhan <> hs.id_benh_nhan ORDER BY lk.id;

SELECT fk.name, COL_NAME(fkc.parent_object_id, fkc.parent_column_id) AS cot,
       OBJECT_NAME(fk.referenced_object_id) AS bang_tham_chieu, fk.is_disabled, fk.is_not_trusted
FROM sys.foreign_keys fk JOIN sys.foreign_key_columns fkc ON fkc.constraint_object_id = fk.object_id
WHERE fk.parent_object_id = OBJECT_ID(N'dbo.ho_so_benh_an');

-- Fill only individual, documented mappings from the source records. A missing measurement or invoice is not proof.
DECLARE @Apply bit = 0;
DECLARE @VerifyConstraints bit = 0;
DECLARE @HoSo TABLE (id bigint PRIMARY KEY, old_patient bigint NOT NULL, verified_patient bigint NOT NULL);
DECLARE @Luot TABLE (id bigint PRIMARY KEY, old_record bigint NOT NULL, verified_record bigint NOT NULL);
IF @Apply = 0 RETURN;
IF DB_NAME() NOT LIKE 'DACN[_]E2E[_]%' AND DB_NAME() NOT LIKE 'DACN[_]COPY[_]%'
    THROW 51000, N'Chỉ bật ghi trên cơ sở dữ liệu kiểm thử hoặc bản sao đã xác minh.', 1;

BEGIN TRANSACTION;
UPDATE hs SET id_benh_nhan = m.verified_patient
FROM dbo.ho_so_benh_an hs JOIN @HoSo m ON m.id = hs.id AND m.old_patient = hs.id_benh_nhan
JOIN dbo.benh_nhan target ON target.id = m.verified_patient
WHERE NOT EXISTS (SELECT 1 FROM dbo.benh_nhan previous WHERE previous.id = m.old_patient)
  AND NOT EXISTS (SELECT 1 FROM dbo.lan_kham lk WHERE lk.id_ho_so = hs.id AND lk.id_benh_nhan <> m.verified_patient);
IF @@ROWCOUNT <> (SELECT COUNT(*) FROM @HoSo) THROW 51001, N'Mapping hồ sơ đã thay đổi hoặc còn lượt khác người bệnh.', 1;

UPDATE lk SET id_ho_so = m.verified_record
FROM dbo.lan_kham lk JOIN @Luot m ON m.id = lk.id AND m.old_record = lk.id_ho_so
JOIN dbo.ho_so_benh_an target ON target.id = m.verified_record AND target.id_benh_nhan = lk.id_benh_nhan
JOIN dbo.benh_nhan bn ON bn.id = target.id_benh_nhan
JOIN dbo.ho_so_benh_an previous ON previous.id = m.old_record
WHERE previous.id_benh_nhan <> lk.id_benh_nhan;
IF @@ROWCOUNT <> (SELECT COUNT(*) FROM @Luot) THROW 51002, N'Mapping lượt đã thay đổi hoặc hồ sơ đích khác người bệnh.', 1;

IF @VerifyConstraints = 1
BEGIN
    IF EXISTS (SELECT 1 FROM dbo.lan_kham lk JOIN dbo.ho_so_benh_an hs ON hs.id = lk.id_ho_so WHERE lk.id_benh_nhan <> hs.id_benh_nhan)
        THROW 51003, N'Còn lượt và hồ sơ khác người bệnh.', 1;
    DECLARE @CheckSql nvarchar(max);
    SELECT @CheckSql = STRING_AGG(CONVERT(nvarchar(max), N'ALTER TABLE dbo.ho_so_benh_an WITH CHECK CHECK CONSTRAINT ' + QUOTENAME(name)), NCHAR(10))
    FROM sys.foreign_keys WHERE parent_object_id = OBJECT_ID(N'dbo.ho_so_benh_an') AND (is_not_trusted = 1 OR is_disabled = 1);
    IF @CheckSql IS NOT NULL EXEC sys.sp_executesql @CheckSql;
END;
COMMIT TRANSACTION;
