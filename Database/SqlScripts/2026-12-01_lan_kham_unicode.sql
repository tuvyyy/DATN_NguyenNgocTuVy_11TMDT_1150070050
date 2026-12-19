SET XACT_ABORT ON;
BEGIN TRANSACTION;

ALTER TABLE dbo.lan_kham ALTER COLUMN chan_doan_so_bo nvarchar(255) COLLATE SQL_Latin1_General_CP1_CI_AS NULL;
ALTER TABLE dbo.lan_kham ALTER COLUMN chan_doan_cuoi nvarchar(255) COLLATE SQL_Latin1_General_CP1_CI_AS NULL;
ALTER TABLE dbo.lan_kham ALTER COLUMN huong_xu_tri nvarchar(50) COLLATE SQL_Latin1_General_CP1_CI_AS NULL;
ALTER TABLE dbo.lan_kham ALTER COLUMN ly_do nvarchar(255) COLLATE SQL_Latin1_General_CP1_CI_AS NULL;
ALTER TABLE dbo.ho_so_benh_an ALTER COLUMN chan_doan nvarchar(255) COLLATE SQL_Latin1_General_CP1_CI_AS NULL;
ALTER TABLE dbo.thuoc ALTER COLUMN ten nvarchar(150) COLLATE SQL_Latin1_General_CP1_CI_AS NOT NULL;
ALTER TABLE dbo.don_thuoc ALTER COLUMN ghi_chu nvarchar(255) COLLATE SQL_Latin1_General_CP1_CI_AS NULL;
ALTER TABLE dbo.hoa_don ALTER COLUMN ghi_chu nvarchar(255) COLLATE SQL_Latin1_General_CP1_CI_AS NULL;
ALTER TABLE dbo.dat_lich ALTER COLUMN ghi_chu nvarchar(255) COLLATE SQL_Latin1_General_CP1_CI_AS NULL;

COMMIT TRANSACTION;
