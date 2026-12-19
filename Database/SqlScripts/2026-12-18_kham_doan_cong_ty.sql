SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- 1. Gói khám doanh nghiệp (Combo dịch vụ khám + CLS)
IF OBJECT_ID(N'dbo.goi_kham_doan', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.goi_kham_doan (
        id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_goi_kham_doan PRIMARY KEY,
        ma_goi VARCHAR(40) NOT NULL,
        ten_goi NVARCHAR(200) NOT NULL,
        mo_ta NVARCHAR(500) NULL,
        gia_goi DECIMAL(18,2) NOT NULL CONSTRAINT DF_goi_kham_doan_gia DEFAULT (0),
        hoat_dong BIT NOT NULL CONSTRAINT DF_goi_kham_doan_hoat_dong DEFAULT (1),
        created_at DATETIME NOT NULL CONSTRAINT DF_goi_kham_doan_created DEFAULT (GETDATE()),
        updated_at DATETIME NULL
    );
    CREATE UNIQUE INDEX UX_goi_kham_doan_ma ON dbo.goi_kham_doan (ma_goi);
END;
GO

IF OBJECT_ID(N'dbo.goi_kham_doan_ct', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.goi_kham_doan_ct (
        id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_goi_kham_doan_ct PRIMARY KEY,
        id_goi BIGINT NOT NULL,
        loai_muc VARCHAR(20) NOT NULL, -- 'DICH_VU' | 'DVKT'
        id_dich_vu BIGINT NULL,
        id_dvkt INT NULL,
        so_luong INT NOT NULL CONSTRAINT DF_goi_kham_doan_ct_sl DEFAULT (1),
        don_gia DECIMAL(18,2) NOT NULL CONSTRAINT DF_goi_kham_doan_ct_gia DEFAULT (0),
        ghi_chu NVARCHAR(300) NULL,
        CONSTRAINT FK_goi_kham_doan_ct_goi FOREIGN KEY (id_goi) REFERENCES dbo.goi_kham_doan(id) ON DELETE CASCADE,
        CONSTRAINT FK_goi_kham_doan_ct_dv FOREIGN KEY (id_dich_vu) REFERENCES dbo.dich_vu(id),
        CONSTRAINT FK_goi_kham_doan_ct_dvkt FOREIGN KEY (id_dvkt) REFERENCES dbo.dvkt(id)
    );
    CREATE INDEX IX_goi_kham_doan_ct_goi ON dbo.goi_kham_doan_ct (id_goi);
END;
GO

-- 2. Đoàn khám / Hợp đồng công ty
IF OBJECT_ID(N'dbo.doan_kham', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.doan_kham (
        id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_doan_kham PRIMARY KEY,
        ma_doan VARCHAR(40) NOT NULL,
        ten_cong_ty NVARCHAR(250) NOT NULL,
        ma_so_thue VARCHAR(50) NULL,
        nguoi_lien_he NVARCHAR(150) NULL,
        sdt_lien_he VARCHAR(30) NULL,
        email_lien_he VARCHAR(150) NULL,
        ngay_kham DATE NOT NULL,
        gio_bat_dau TIME(0) NOT NULL CONSTRAINT DF_doan_kham_gio DEFAULT ('07:30:00'),
        so_nguoi_moi_khung INT NOT NULL CONSTRAINT DF_doan_kham_slot_size DEFAULT (20),
        thoi_luong_khung_phut INT NOT NULL CONSTRAINT DF_doan_kham_slot_min DEFAULT (60),
        id_goi_mac_dinh BIGINT NULL,
        trang_thai VARCHAR(30) NOT NULL CONSTRAINT DF_doan_kham_tt DEFAULT ('DANG_MO'),
        id_hoa_don_tong BIGINT NULL,
        ghi_chu NVARCHAR(500) NULL,
        id_nguoi_tao BIGINT NULL,
        created_at DATETIME NOT NULL CONSTRAINT DF_doan_kham_created DEFAULT (GETDATE()),
        updated_at DATETIME NULL,
        CONSTRAINT FK_doan_kham_goi FOREIGN KEY (id_goi_mac_dinh) REFERENCES dbo.goi_kham_doan(id),
        CONSTRAINT FK_doan_kham_hd FOREIGN KEY (id_hoa_don_tong) REFERENCES dbo.hoa_don(id),
        CONSTRAINT FK_doan_kham_user FOREIGN KEY (id_nguoi_tao) REFERENCES dbo.nguoi_dung(id)
    );
    CREATE UNIQUE INDEX UX_doan_kham_ma ON dbo.doan_kham (ma_doan);
    CREATE INDEX IX_doan_kham_ngay ON dbo.doan_kham (ngay_kham DESC);
END;
GO

-- 3. Mở rộng nullable cho dat_lich, ho_so_benh_an, hoa_don
IF COL_LENGTH(N'dbo.dat_lich', N'id_doan_kham') IS NULL
BEGIN
    ALTER TABLE dbo.dat_lich ADD id_doan_kham BIGINT NULL;
    ALTER TABLE dbo.dat_lich ADD CONSTRAINT FK_dat_lich_doan_kham FOREIGN KEY (id_doan_kham) REFERENCES dbo.doan_kham(id);
    CREATE INDEX IX_dat_lich_doan_kham ON dbo.dat_lich (id_doan_kham);
END;
GO

IF COL_LENGTH(N'dbo.dat_lich', N'id_goi_kham_doan') IS NULL
BEGIN
    ALTER TABLE dbo.dat_lich ADD id_goi_kham_doan BIGINT NULL;
    ALTER TABLE dbo.dat_lich ADD CONSTRAINT FK_dat_lich_goi_kham_doan FOREIGN KEY (id_goi_kham_doan) REFERENCES dbo.goi_kham_doan(id);
END;
GO

IF COL_LENGTH(N'dbo.ho_so_benh_an', N'id_doan_kham') IS NULL
BEGIN
    ALTER TABLE dbo.ho_so_benh_an ADD id_doan_kham BIGINT NULL;
    ALTER TABLE dbo.ho_so_benh_an ADD CONSTRAINT FK_ho_so_benh_an_doan_kham FOREIGN KEY (id_doan_kham) REFERENCES dbo.doan_kham(id);
    CREATE INDEX IX_ho_so_benh_an_doan_kham ON dbo.ho_so_benh_an (id_doan_kham);
END;
GO

IF COL_LENGTH(N'dbo.hoa_don', N'id_doan_kham') IS NULL
BEGIN
    ALTER TABLE dbo.hoa_don ADD id_doan_kham BIGINT NULL;
    ALTER TABLE dbo.hoa_don ADD CONSTRAINT FK_hoa_don_doan_kham FOREIGN KEY (id_doan_kham) REFERENCES dbo.doan_kham(id);
END;
GO

-- 4. Seed 2 gói khám doanh nghiệp mẫu (idempotent)
IF NOT EXISTS (SELECT 1 FROM dbo.goi_kham_doan WHERE ma_goi = 'GOI_DN_CO_BAN')
BEGIN
    INSERT INTO dbo.goi_kham_doan (ma_goi, ten_goi, mo_ta, gia_goi, hoat_dong)
    VALUES (
        'GOI_DN_CO_BAN',
        N'Gói khám sức khỏe doanh nghiệp Cơ bản',
        N'Khám nội tổng quát kèm các xét nghiệm cận lâm sàng cơ bản định kỳ.',
        0,
        1
    );

    DECLARE @goiBasicId BIGINT = SCOPE_IDENTITY();

    INSERT INTO dbo.goi_kham_doan_ct (id_goi, loai_muc, id_dich_vu, so_luong, don_gia)
    SELECT TOP 1 @goiBasicId, 'DICH_VU', dv.id, 1,
        ISNULL((SELECT TOP 1 g.don_gia FROM dbo.dich_vu_gia g WHERE g.id_dich_vu = dv.id AND g.hoat_dong = 1 ORDER BY g.ngay_ap_dung DESC), 150000)
    FROM dbo.dich_vu dv
    WHERE dv.hoat_dong = 1
    ORDER BY dv.id;

    INSERT INTO dbo.goi_kham_doan_ct (id_goi, loai_muc, id_dvkt, so_luong, don_gia)
    SELECT TOP 2 @goiBasicId, 'DVKT', d.id, 1,
        ISNULL((SELECT TOP 1 g.don_gia FROM dbo.dvkt_gia g WHERE g.id_dvkt = d.id ORDER BY g.tu_ngay DESC), 100000)
    FROM dbo.dvkt d
    WHERE d.hoat_dong = 1
    ORDER BY d.id;

    UPDATE dbo.goi_kham_doan
    SET gia_goi = ISNULL((SELECT SUM(so_luong * don_gia) FROM dbo.goi_kham_doan_ct WHERE id_goi = @goiBasicId), 0)
    WHERE id = @goiBasicId;
END;
GO

IF NOT EXISTS (SELECT 1 FROM dbo.goi_kham_doan WHERE ma_goi = 'GOI_DN_NANG_CAO')
BEGIN
    INSERT INTO dbo.goi_kham_doan (ma_goi, ten_goi, mo_ta, gia_goi, hoat_dong)
    VALUES (
        'GOI_DN_NANG_CAO',
        N'Gói khám sức khỏe doanh nghiệp Nâng cao',
        N'Khám tổng quát mở rộng kèm danh mục cận lâm sàng chuyên sâu cho nhân sự quản lý.',
        0,
        1
    );

    DECLARE @goiAdvId BIGINT = SCOPE_IDENTITY();

    INSERT INTO dbo.goi_kham_doan_ct (id_goi, loai_muc, id_dich_vu, so_luong, don_gia)
    SELECT TOP 1 @goiAdvId, 'DICH_VU', dv.id, 1,
        ISNULL((SELECT TOP 1 g.don_gia FROM dbo.dich_vu_gia g WHERE g.id_dich_vu = dv.id AND g.hoat_dong = 1 ORDER BY g.ngay_ap_dung DESC), 200000)
    FROM dbo.dich_vu dv
    WHERE dv.hoat_dong = 1
    ORDER BY dv.id;

    INSERT INTO dbo.goi_kham_doan_ct (id_goi, loai_muc, id_dvkt, so_luong, don_gia)
    SELECT TOP 4 @goiAdvId, 'DVKT', d.id, 1,
        ISNULL((SELECT TOP 1 g.don_gia FROM dbo.dvkt_gia g WHERE g.id_dvkt = d.id ORDER BY g.tu_ngay DESC), 120000)
    FROM dbo.dvkt d
    WHERE d.hoat_dong = 1
    ORDER BY d.id;

    UPDATE dbo.goi_kham_doan
    SET gia_goi = ISNULL((SELECT SUM(so_luong * don_gia) FROM dbo.goi_kham_doan_ct WHERE id_goi = @goiAdvId), 0)
    WHERE id = @goiAdvId;
END;
GO
