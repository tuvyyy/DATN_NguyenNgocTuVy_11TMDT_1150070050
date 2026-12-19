-- Run on the selected clinic database. Never switch databases or replace existing policy decisions.
SET XACT_ABORT ON;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @lock int;
    EXEC @lock = sys.sp_getapplock @Resource = N'Clinic:PolicySchema', @LockMode = 'Exclusive',
        @LockOwner = 'Transaction', @LockTimeout = 10000;
    IF @lock < 0 THROW 51000, 'Policy schema is busy', 1;

    IF OBJECT_ID(N'dbo.chinh_sach', 'U') IS NULL
    CREATE TABLE dbo.chinh_sach (
        ma_chinh_sach varchar(10) NOT NULL PRIMARY KEY,
        dang_ap_dung bit NOT NULL DEFAULT 1,
        ngay_hieu_luc date NOT NULL DEFAULT CONVERT(date,GETDATE()),
        gia_tri_cho bit NULL,
        ngay_cho date NULL,
        phien_ban int NOT NULL DEFAULT 0,
        CONSTRAINT CK_cs_schedule CHECK (
            (gia_tri_cho IS NULL AND ngay_cho IS NULL) OR
            (gia_tri_cho IS NOT NULL AND ngay_cho IS NOT NULL AND ngay_cho > ngay_hieu_luc AND gia_tri_cho <> dang_ap_dung)),
        CONSTRAINT CK_cs_fixed CHECK (ma_chinh_sach = 'CS01' OR (dang_ap_dung=1 AND gia_tri_cho IS NULL))
    );

    INSERT dbo.chinh_sach(ma_chinh_sach)
    SELECT v.ma FROM (VALUES ('CS01'),('CS02'),('CS03'),('CS04'),('CS05'),('CS06'),('CS07'),('CS08')) v(ma)
    WHERE NOT EXISTS (SELECT 1 FROM dbo.chinh_sach c WHERE c.ma_chinh_sach=v.ma);

    IF OBJECT_ID(N'dbo.chinh_sach_lich_su','U') IS NULL
    CREATE TABLE dbo.chinh_sach_lich_su (
        id bigint IDENTITY PRIMARY KEY,
        ma_chinh_sach varchar(10) NOT NULL REFERENCES dbo.chinh_sach(ma_chinh_sach),
        phien_ban int NOT NULL,
        gia_tri_cu bit NOT NULL,
        ngay_cu date NOT NULL,
        gia_tri_moi bit NOT NULL,
        ngay_hieu_luc date NOT NULL,
        thao_tac nvarchar(40) NOT NULL,
        ly_do nvarchar(300) NOT NULL CHECK (LEN(LTRIM(RTRIM(ly_do)))>0),
        nguoi_thay_doi bigint NOT NULL REFERENCES dbo.nguoi_dung(id),
        thoi_diem datetime2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UNIQUE (ma_chinh_sach, phien_ban)
    );
    COMMIT;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK;
    THROW;
END CATCH;
