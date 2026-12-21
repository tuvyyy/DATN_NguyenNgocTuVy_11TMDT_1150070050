$ErrorActionPreference = 'Stop'
$api = 'https://localhost:7007/api'
if ((Invoke-RestMethod "$api/operations/health").database -cne 'DACN') { throw 'Expected DACN' }
$query = @"
SET NOCOUNT ON;
SELECT b.id,h.id_khu_tiep_don,h.id_quay_tiep_don,l.id_phong
FROM dbo.benh_nhan b JOIN dbo.ho_so_benh_an h ON h.id_benh_nhan=b.id
JOIN dbo.ho_so_benh_an a ON a.ma_hs='DEMO-SHOW-A'
JOIN dbo.lan_kham l ON l.id_ho_so=a.id AND l.trang_thai='CHO_KHAM'
WHERE b.ma_bn='DEMO-SHOW-C' AND h.ma_hs=b.ma_bn AND h.trang_thai='DA_TIEP_DON'
AND h.ngay_tao_date=CONVERT(date,GETDATE());
"@
$row = sqlcmd -S 'lpc:.\SQLEXPRESS' -d DACN -E -C -b -W -h -1 -s ',' -Q $query
if ($LASTEXITCODE -ne 0 -or @($row).Count -ne 1 -or $row -notmatch '^\d+,\d+,\d+,\d+$') { throw 'Run the demo seed first.' }
$patient,$area,$counter,$room = $row.Split(',')
function Get-DemoHeaders([string]$user) {
    $secret = Read-Host "Mật khẩu $user" -AsSecureString
    $credential = [pscredential]::new($user,$secret)
    $body = @{ tenDangNhap=$user; matKhau=$credential.GetNetworkCredential().Password } | ConvertTo-Json
    $login = Invoke-RestMethod "$api/Auth/login" -Method Post -ContentType 'application/json; charset=utf-8' -Body $body
    if (!$login.token) { throw "Login failed for $user" }
    Write-Host "PASS login $user"
    return @{ Authorization="Bearer $($login.token)" }
}
$queue = Invoke-RestMethod "$api/LanKham/cho-kham?idBacSi=5&idPhong=$room" -Headers (Get-DemoHeaders doctor1)
if ($queue.data.maBenhNhan -notcontains 'DEMO-SHOW-A') { throw 'A missing' }
Write-Host "PASS A / room $room"
$ct = Invoke-RestMethod "$api/ct-review" -Headers (Get-DemoHeaders doctor2)
if ($ct.maBn -notcontains 'DEMO-SHOW-B') { throw 'B missing' }
Write-Host 'PASS B / CT'
$body = @{
    idBenhNhan=[long]$patient
    thongTinTiepDon=@{
        idKhuTiepDon=[int]$area; idQuayTiepDon=[int]$counter
        nguonTiepNhan='Trực tiếp'; loaiKham='Khám mới'; lyDoKham='Kiểm tra BR01'
        mucUuTien='Thường'; doiTuongThanhToan='Tự phí'
    }
} | ConvertTo-Json
$headers = Get-DemoHeaders recep1
try {
    $null = Invoke-RestMethod "$api/tiepdon/v2/encounters/save" -Method Post -Headers $headers -ContentType 'application/json; charset=utf-8' -Body $body
    throw 'Expected HTTP 409'
} catch {
    if ([int]$_.Exception.Response.StatusCode -ne 409 -or $_.ErrorDetails.Message -notmatch 'ACTIVE_ENCOUNTER_EXISTS') { throw }
    Write-Host 'PASS C / HTTP 409 ACTIVE_ENCOUNTER_EXISTS'
}
