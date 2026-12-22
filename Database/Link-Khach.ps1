<#
Mở một bản trải nghiệm cho khách qua đường link công khai. Dữ liệu nằm riêng ở DACN_KHACH, DACN không bị ảnh hưởng.

  Link-Khach.ps1 bat       Bật bản khách và lấy link
  Link-Khach.ps1 tat       Tắt link và bản khách
  Link-Khach.ps1 dat-lai   Sao lại dữ liệu từ DACN, làm sạch, nạp lại ca mẫu A, B, C
  Link-Khach.ps1 dong-goi  Đóng gói lại web và API sau khi sửa code
#>
param([ValidateSet('bat','tat','dat-lai','dong-goi')][string]$Lam = 'bat')
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$work = Join-Path $root '.khach'
$api = Join-Path $work 'api'
$pidFile = Join-Path $work 'dang-chay.json'
$linkFile = Join-Path $work 'link.txt'
$port = 5080
$guestDb = 'DACN_KHACH'

function Invoke-Sql([string]$Database, [string[]]$Rest) {
    & sqlcmd -S 'lpc:.\SQLEXPRESS' -d $Database -E -C -b -I -f 65001 -W @Rest
    if ($LASTEXITCODE -ne 0) { throw "sqlcmd lỗi ($LASTEXITCODE)" }
}

function Stop-Khach {
    if (-not (Test-Path $pidFile)) { return }
    # Windows PowerShell trả cả mảng thành một phần tử, nên phải gán ra biến rồi mới duyệt.
    $list = Get-Content $pidFile -Raw | ConvertFrom-Json
    foreach ($saved in $list) {
        $process = Get-Process -Id $saved.id -ErrorAction SilentlyContinue
        # Số tiến trình có thể đã được cấp cho chương trình khác, nên so cả giờ khởi động.
        if ($process -and $process.StartTime.ToFileTimeUtc() -eq $saved.start) {
            Stop-Process -InputObject $process -Force
            $process.WaitForExit(10000) | Out-Null
        }
    }
    Remove-Item $pidFile, $linkFile -ErrorAction SilentlyContinue
    if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) { throw "Cổng $port vẫn còn chương trình chạy, chưa tắt hết" }
}

function Save-Processes($List) {
    $rows = @($List | ForEach-Object { @{ id = $_.Id; start = $_.StartTime.ToFileTimeUtc() } })
    ConvertTo-Json -InputObject $rows | Set-Content $pidFile -Encoding ascii
}

function Build-Khach {
    Write-Host 'Đóng gói web...'
    $web = Join-Path $work 'web'
    $old = @{ REACT_APP_GUEST = $env:REACT_APP_GUEST; BUILD_PATH = $env:BUILD_PATH; GENERATE_SOURCEMAP = $env:GENERATE_SOURCEMAP; CI = $env:CI }
    $env:REACT_APP_GUEST = '1'; $env:BUILD_PATH = $web; $env:GENERATE_SOURCEMAP = 'false'; $env:CI = $null
    Push-Location (Join-Path $root 'Frontend\clinic-web')
    try {
        & npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw 'Đóng gói web lỗi' }
    } finally {
        Pop-Location
        foreach ($name in $old.Keys) { [Environment]::SetEnvironmentVariable($name, $old[$name]) }
    }
    Write-Host 'Đóng gói API...'
    & dotnet publish (Join-Path $root 'Backend\Clinic.Api') -c Release -o $api --nologo -v quiet
    if ($LASTEXITCODE -ne 0) { throw 'Đóng gói API lỗi' }
    $www = Join-Path $api 'wwwroot'
    # Không đưa kết quả khám và ảnh đại diện của bản chính lên bản khách.
    foreach ($private in 'pdf-ketqua', 'uploads') {
        $path = Join-Path $www $private
        if (Test-Path $path) { Remove-Item $path -Recurse -Force }
    }
    Copy-Item (Join-Path $web '*') $www -Recurse -Force
    Copy-Item (Join-Path $root 'province.json'), (Join-Path $root 'ward.json') $api -Force
}

function Reset-Database {
    Write-Host "Tạo lại $guestDb từ DACN..."
    Invoke-Sql 'master' @('-Q', @"
SET NOCOUNT ON;
DECLARE @bak nvarchar(4000)=CONVERT(nvarchar(3900),SERVERPROPERTY('InstanceDefaultBackupPath'))+N'\$($guestDb)_nguon.bak';
DECLARE @data nvarchar(4000)=CONVERT(nvarchar(3900),SERVERPROPERTY('InstanceDefaultDataPath'))+N'$($guestDb).mdf';
DECLARE @log nvarchar(4000)=CONVERT(nvarchar(3900),SERVERPROPERTY('InstanceDefaultLogPath'))+N'$($guestDb)_log.ldf';
BACKUP DATABASE [DACN] TO DISK=@bak WITH COPY_ONLY, INIT, CHECKSUM;
IF DB_ID(N'$guestDb') IS NOT NULL ALTER DATABASE [$guestDb] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
RESTORE DATABASE [$guestDb] FROM DISK=@bak WITH REPLACE, CHECKSUM, MOVE N'DACN' TO @data, MOVE N'DACN_log' TO @log;
ALTER DATABASE [$guestDb] SET MULTI_USER;
"@)
    Invoke-Sql $guestDb @('-i', (Join-Path $PSScriptRoot 'SqlScripts\khach_lam_sach.sql'))
    $source = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'SqlScripts\2026-12-21_seed_demo_show.sql'))
    $seed = $source.Replace('USE [DACN];', "USE [$guestDb];")
    if ($seed -eq $source -or $seed -match 'USE \[DACN\]') { throw 'Không đổi được tên database trong file nạp ca mẫu' }
    $file = Join-Path $work 'nap-ca-mau.sql'
    [IO.File]::WriteAllText($file, $seed, (New-Object Text.UTF8Encoding $true))
    Invoke-Sql $guestDb @('-i', $file)
}

function Start-Khach {
    if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) { throw "Cổng $port đang có chương trình khác dùng" }
    $random = New-Object byte[] 48
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($random)
    # Khóa ký phiên đăng nhập trong mã nguồn là công khai, nên bản khách dùng khóa mới mỗi lần bật.
    $guestEnv = @{
        ASPNETCORE_ENVIRONMENT = 'Khach'; ASPNETCORE_URLS = "http://127.0.0.1:$port"; Jwt__Key = [Convert]::ToBase64String($random)
        ConnectionStrings__DefaultConnection = $null; Sheets__Mode = 'Off'; GuestMode = 'true'
    }
    $old = @{}
    foreach ($name in $guestEnv.Keys) { $old[$name] = [Environment]::GetEnvironmentVariable($name); [Environment]::SetEnvironmentVariable($name, $guestEnv[$name]) }
    try {
        $server = Start-Process dotnet 'Clinic.Api.dll' -WorkingDirectory $api -WindowStyle Hidden -PassThru `
            -RedirectStandardOutput (Join-Path $work 'api.log') -RedirectStandardError (Join-Path $work 'api-loi.log')
    } finally {
        foreach ($name in $old.Keys) { [Environment]::SetEnvironmentVariable($name, $old[$name]) }
    }
    Save-Processes @($server)
    $health = $null
    foreach ($try in 1..60) {
        Start-Sleep -Milliseconds 500
        if ($server.HasExited) { throw "API bản khách không chạy được. Xem $work\api.log" }
        try { $health = Invoke-RestMethod "http://127.0.0.1:$port/api/operations/health" -TimeoutSec 3; break } catch { }
    }
    if (-not $health -or $health.database -ne $guestDb) { Stop-Khach; throw "Bản khách không dùng đúng $guestDb nên đã tắt" }

    $tunnelLog = Join-Path $work 'tunnel.log'
    $config = Join-Path $work 'tunnel.yml'
    Set-Content $config '' -Encoding ascii
    $tunnel = Start-Process cloudflared "tunnel --no-autoupdate --config `"$config`" --url http://127.0.0.1:$port" -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput (Join-Path $work 'tunnel-out.log') -RedirectStandardError $tunnelLog
    Save-Processes @($server, $tunnel)
    $link = $null
    foreach ($try in 1..60) {
        Start-Sleep -Milliseconds 500
        if ($tunnel.HasExited) { break }
        $text = [string](Get-Content $tunnelLog -Raw -ErrorAction SilentlyContinue)
        if ($text -match 'https://[a-z0-9-]+\.trycloudflare\.com' -and $text -match 'Registered tunnel connection') {
            $link = [regex]::Match($text, 'https://[a-z0-9]+(-[a-z0-9]+)+\.trycloudflare\.com').Value; break
        }
    }
    if (-not $link) { Stop-Khach; throw "Không mở được link. Kiểm tra mạng rồi xem $tunnelLog" }
    Set-Content $linkFile $link -Encoding ascii
    Write-Host ''
    Write-Host "LINK CHO KHÁCH: $link" -ForegroundColor Green
    Write-Host 'Giữ laptop mở và có mạng. Tắt rồi bật lại thì link sẽ đổi.'
}

New-Item $work -ItemType Directory -Force | Out-Null
switch ($Lam) {
    'tat' { Stop-Khach; Write-Host 'Đã tắt link và bản khách.' }
    'dong-goi' { Stop-Khach; Build-Khach; Write-Host 'Đã đóng gói. Chạy "bat" để lấy link mới.' }
    'dat-lai' {
        # Kết nối cũ của API tự nối lại, nên link đang mở vẫn dùng tiếp được.
        Reset-Database
        Write-Host 'Đã đặt lại dữ liệu bản khách.'
    }
    'bat' {
        Stop-Khach
        if (-not (Test-Path (Join-Path $api 'wwwroot\index.html'))) { Build-Khach }
        $exists = & sqlcmd -S 'lpc:.\SQLEXPRESS' -E -C -b -h -1 -W -Q "SET NOCOUNT ON; SELECT COUNT(*) FROM sys.databases WHERE name=N'$guestDb'"
        if ("$exists".Trim() -ne '1') { Reset-Database }
        Start-Khach
    }
}
