$ErrorActionPreference = 'Stop'
if ($args.Count) { throw 'This script accepts no arguments.' }
$connectionArgs = '-S','lpc:.\SQLEXPRESS','-d','DACN','-E','-C','-b','-I','-f','65001','-W'
function Invoke-DacnSql {
    & sqlcmd @connectionArgs @args
    if ($LASTEXITCODE -ne 0) { throw "sqlcmd failed ($LASTEXITCODE)" }
}
$stamp = Get-Date -Format 'yyyyMMdd_HHmmss_fff'
Invoke-DacnSql -Q "
DECLARE @file nvarchar(4000) = CONVERT(nvarchar(3900), SERVERPROPERTY('InstanceDefaultBackupPath')) + N'\DACN_$stamp.bak';
PRINT @file;
BACKUP DATABASE [DACN] TO DISK=@file WITH COPY_ONLY, CHECKSUM;
RESTORE VERIFYONLY FROM DISK=@file WITH CHECKSUM;"
foreach ($file in '2026-12-19_bieu_mau.sql','2026-12-19_chinh_sach.sql') {
    Invoke-DacnSql -i (Join-Path $PSScriptRoot "SqlScripts\$file")
    Write-Host "OK $file"
}
Invoke-DacnSql -Q "
SET NOCOUNT ON;
SELECT t.name, STRING_AGG(c.name, ', ') AS columns_added
FROM sys.tables t JOIN sys.columns c ON c.object_id=t.object_id
WHERE (t.name='dvkt_ket_qua' AND c.name IN ('nguoi_nhap_id','nhap_luc','ket_luan_ct','di_ung_ct','dan_do_ct','lan_chup','bac_si_doc_id','xac_nhan_luc','mau_ket_qua'))
OR (t.name='chi_dinh_dvkt' AND c.name IN ('bac_si_chi_dinh_id','chan_doan_chi_dinh'))
OR (t.name='don_thuoc' AND c.name IN ('ma_don_in','nguoi_dua_tre','can_nang_ke','ma_bao_hiem','lien_he_ke'))
OR (t.name='chi_tiet_don_thuoc' AND c.name IN ('hoat_chat_ke','ham_luong_ke','ten_thuoc_ke','duong_dung','loai_ten'))
GROUP BY t.name;
SELECT COUNT(*) chinh_sach FROM dbo.chinh_sach;
SELECT COUNT(*) chinh_sach_lich_su FROM dbo.chinh_sach_lich_su;"
