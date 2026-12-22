<#
Mở một bản trải nghiệm cho khách qua đường link công khai. Dữ liệu nằm riêng ở DACN_KHACH, DACN không bị ảnh hưởng.

  Link-Khach.ps1 bat       Bật bản khách và lấy link
  Link-Khach.ps1 tat       Tắt link và bản khách
  Link-Khach.ps1 dat-lai   Sao lại dữ liệu từ DACN, làm sạch, nạp lại ca mẫu A, B, C
  Link-Khach.ps1 dong-goi  Đóng gói lại web và API sau khi sửa code
  Link-Khach.ps1 may-chu   Tạo web.zip và DACN_KHACH.bak để tải lên máy chủ thuê (chạy cả khi tắt laptop)
  Link-Khach.ps1 ket-noi   Ghi chuỗi kết nối database của máy chủ vào web.zip
  Link-Khach.ps1 dat-lai-web   Nạp lại ca mẫu theo ngày hôm nay cho web trên máy chủ (chạy sáng ngày bảo vệ)
#>
param([ValidateSet('bat','tat','dat-lai','dong-goi','may-chu','ket-noi','dat-lai-web')][string]$Lam = 'bat', [string]$MayChuSql, [string]$TenDb, [string]$TaiKhoan)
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

function Build-Khach([string]$api) {
    Write-Host 'Đóng gói web...'
    $web = "$api-web"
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

# Lấy file nạp ca mẫu của bản chính, đổi sang database khách.
function Get-CaMau([string]$Dau) {
    $source = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'SqlScripts\2026-12-21_seed_demo_show.sql'))
    $seed = $source.Replace('USE [DACN];', $Dau)
    if ($seed -eq $source -or $seed -match 'USE \[DACN\]') { throw 'Không đổi được tên database trong file nạp ca mẫu' }
    # Bác sĩ của bản khách có mọi phòng, còn ca mẫu phải nằm ở Ngoại thần kinh (PK02).
    $room = $seed.Replace('WHERE b.id_bac_si=5 AND p.hoat_dong=1', "WHERE b.id_bac_si=5 AND p.hoat_dong=1 AND p.ma_phong='PK02'")
    if ($room -eq $seed) { throw 'Không chọn được phòng cho ca mẫu' }
    # Máy chủ thuê đặt ở nước khác, ca mẫu phải theo ngày giờ Việt Nam.
    return $room.Replace('GETDATE()', "CONVERT(datetime,SYSDATETIMEOFFSET() AT TIME ZONE 'SE Asia Standard Time')")
}

# Nạp lại ca mẫu cho web trên máy chủ thuê, dùng chuỗi kết nối đã gõ ở lệnh ket-noi.
function Reset-Web {
    $file = Join-Path $work 'may-chu\web\appsettings.Khach.json'
    $connection = if (Test-Path $file) { [string]([IO.File]::ReadAllText($file) | ConvertFrom-Json).ConnectionStrings.DefaultConnection }
    if (-not $connection) { throw 'Chưa có chuỗi kết nối. Chạy "ket-noi" trước.' }
    $sql = New-Object System.Data.SqlClient.SqlConnection $connection
    try {
        try { $sql.Open() } catch { throw "Chưa kết nối được máy chủ: $($_.Exception.GetBaseException().Message)" }
        $command = $sql.CreateCommand()
        $command.CommandTimeout = 120
        $command.CommandText = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'SqlScripts\khach_mo_phong.sql'))
        [void]$command.ExecuteNonQuery()
        $command.CommandText = Get-CaMau "IF DB_NAME()=N'DACN' THROW 52001,'This script only runs on the guest copy',1;"
        [void]$command.ExecuteNonQuery()
        # Thiếu khoảng tham chiếu thì kết quả xét nghiệm mẫu hiện chữ "Âm tính" kèm đơn vị.
        $command.CommandText = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'SqlScripts\2026-12-22_khoang_tham_chieu_chi_tieu.sql'))
        [void]$command.ExecuteNonQuery()
        $command.CommandText = 'SELECT COUNT(*) FROM dbo.dvkt_chi_tieu WHERE gioi_han_thap IS NOT NULL AND gioi_han_cao IS NOT NULL'
        Write-Host "Chỉ tiêu xét nghiệm có khoảng tham chiếu: $($command.ExecuteScalar())"
        $command.CommandText = "SELECT STRING_AGG(CONCAT(RIGHT(h.ma_hs,1),': ',h.trang_thai,' ',CONVERT(varchar(16),h.ngay_tao,120)),'; ') FROM dbo.ho_so_benh_an h WHERE h.ma_hs LIKE 'DEMO-SHOW-_'"
        Write-Host "Đã nạp lại ca mẫu trên web. $($command.ExecuteScalar())" -ForegroundColor Green
    } finally { $sql.Dispose() }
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
    Invoke-Sql $guestDb @('-i', (Join-Path $PSScriptRoot 'SqlScripts\khach_mo_phong.sql'))
    $seed = Get-CaMau "USE [$guestDb];"
    $file = Join-Path $work 'nap-ca-mau.sql'
    [IO.File]::WriteAllText($file, $seed, (New-Object Text.UTF8Encoding $true))
    Invoke-Sql $guestDb @('-i', $file)
}

function Compress-MayChu {
    $zip = Join-Path $work 'may-chu\web.zip'
    if (Test-Path $zip) { Remove-Item $zip }
    # tar của Windows lỗi khi đường dẫn có dấu tiếng Việt.
    Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
    $site = Join-Path $work 'may-chu\web'
    $archive = [IO.Compression.ZipFile]::Open($zip, 'Create')
    try {
        foreach ($item in Get-ChildItem $site -Recurse -File) {
            # CreateFromDirectory của Windows PowerShell ghi dấu \ trong tên, máy chủ có thể giải nén sai thư mục.
            $name = $item.FullName.Substring($site.Length + 1).Replace('\', '/')
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $item.FullName, $name, 'Optimal')
        }
    } finally { $archive.Dispose() }
}

function Set-KetNoi {
    $file = Join-Path $work 'may-chu\web\appsettings.Khach.json'
    if (-not (Test-Path $file)) { throw 'Chưa có gói máy chủ. Chạy "may-chu" trước.' }
    if (-not ($MayChuSql -and $TenDb -and $TaiKhoan)) { throw 'Thiếu thông tin. Cách dùng: ket-noi -MayChuSql <server> -TenDb <database> -TaiKhoan <login>' }
    $secure = Read-Host "Gõ mật khẩu database của $TaiKhoan rồi Enter (chữ gõ sẽ hiện thành dấu *)" -AsSecureString
    $builder = New-Object System.Data.SqlClient.SqlConnectionStringBuilder
    $builder['Data Source'] = $MayChuSql
    $builder['Initial Catalog'] = $TenDb
    $builder['User ID'] = $TaiKhoan
    $builder['Password'] = (New-Object Management.Automation.PSCredential 'x', $secure).GetNetworkCredential().Password
    $builder['Encrypt'] = $true
    $builder['TrustServerCertificate'] = $true
    $builder['Connect Timeout'] = 30
    $connection = $builder.ConnectionString
    Write-Host 'Đang thử kết nối...'
    $test = New-Object System.Data.SqlClient.SqlConnection $connection
    try {
        try { $test.Open() } catch { throw "Chưa kết nối được, web.zip chưa bị sửa: $($_.Exception.GetBaseException().Message)" }
        Write-Host 'Kết nối được. Đang mở đủ phòng khám và dịch vụ...'
        $command = $test.CreateCommand()
        $command.CommandTimeout = 120
        $command.CommandText = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'SqlScripts\khach_mo_phong.sql'))
        try { [void]$command.ExecuteNonQuery() } catch { throw "Kết nối được nhưng chưa cập nhật được dữ liệu, web.zip chưa bị sửa: $($_.Exception.GetBaseException().Message)" }
        $command.CommandText = "SELECT CONCAT((SELECT COUNT(*) FROM dbo.bac_si_phong WHERE id_bac_si=5),N' phòng khám, ',(SELECT COUNT(*) FROM dbo.dvkt WHERE hoat_dong=1),N' dịch vụ')"
        Write-Host "Trên máy chủ có: $($command.ExecuteScalar())"
    } finally { $test.Dispose() }
    $settings = [IO.File]::ReadAllText($file) | ConvertFrom-Json
    $settings.ConnectionStrings.DefaultConnection = $connection
    [IO.File]::WriteAllText($file, ($settings | ConvertTo-Json -Depth 5))
    Compress-MayChu
    Write-Host "Xong. Tải file này lên máy chủ: $(Join-Path $work 'may-chu\web.zip')" -ForegroundColor Green
}

function Export-MayChu {
    $out = Join-Path $work 'may-chu'
    $site = Join-Path $out 'web'
    New-Item $out -ItemType Directory -Force | Out-Null
    # Đóng gói lại thì giữ chuỗi kết nối đã gõ, khỏi phải chạy "ket-noi" lần nữa.
    $oldFile = Join-Path $site 'appsettings.Khach.json'
    $oldConnection = ''
    if (Test-Path $oldFile) { $oldConnection = [string]([IO.File]::ReadAllText($oldFile) | ConvertFrom-Json).ConnectionStrings.DefaultConnection }
    if (Test-Path $site) { Remove-Item $site -Recurse -Force }
    Build-Khach $site
    # Máy chủ chạy Windows: bỏ thư viện của hệ điều hành khác cho nhẹ.
    Get-ChildItem (Join-Path $site 'runtimes') -Directory | Where-Object Name -notin 'win', 'win-x64', 'win-x86' | Remove-Item -Recurse -Force
    Get-ChildItem $site -Recurse -Filter '*.pdb' | Remove-Item -Force

    $random = New-Object byte[] 48
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($random)
    $settingsFile = Join-Path $site 'appsettings.Khach.json'
    $settings = [IO.File]::ReadAllText($settingsFile) | ConvertFrom-Json
    $settings.ConnectionStrings.DefaultConnection = $oldConnection
    $settings | Add-Member Jwt ([pscustomobject]@{ Key = [Convert]::ToBase64String($random) })
    [IO.File]::WriteAllText($settingsFile, ($settings | ConvertTo-Json -Depth 5))
    # WebDAV của IIS chặn PUT và DELETE nên phải bỏ ra.
    [IO.File]::WriteAllText((Join-Path $site 'web.config'), @"
<?xml version="1.0" encoding="utf-8"?>
<configuration>
  <location path="." inheritInChildApplications="false">
    <system.webServer>
      <modules>
        <remove name="WebDAVModule" />
      </modules>
      <handlers>
        <remove name="WebDAV" />
        <add name="aspNetCore" path="*" verb="*" modules="AspNetCoreModuleV2" resourceType="Unspecified" />
      </handlers>
      <aspNetCore processPath="dotnet" arguments=".\Clinic.Api.dll" stdoutLogEnabled="false" stdoutLogFile=".\logs\stdout" hostingModel="inprocess">
        <environmentVariables>
          <environmentVariable name="ASPNETCORE_ENVIRONMENT" value="Khach" />
        </environmentVariables>
      </aspNetCore>
    </system.webServer>
  </location>
</configuration>
"@)
    Compress-MayChu

    Reset-Database
    $bak = Join-Path $out "$guestDb.bak"
    & icacls $out /grant 'NT SERVICE\MSSQL$SQLEXPRESS:(OI)(CI)M' /Q | Out-Null
    Invoke-Sql 'master' @('-Q', "BACKUP DATABASE [$guestDb] TO DISK=N'$($bak.Replace("'","''"))' WITH COPY_ONLY, INIT, FORMAT, CHECKSUM")
    Write-Host ''
    Write-Host "Đã tạo xong trong $out" -ForegroundColor Green
    Write-Host '  DACN_KHACH.bak: tải lên phần database của máy chủ.'
    Write-Host '  web.zip: chạy lệnh "ket-noi" trước rồi mới tải lên.'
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
    $link = $null
    # Cloudflare đôi lúc không trả lời, nên thử lại. Hai lần sau dùng http2 (TCP) vì có mạng chặn quic (UDP).
    foreach ($protocol in 'auto', 'auto', 'http2', 'http2') {
        Write-Host 'Đang xin link từ Cloudflare...'
        $tunnel = Start-Process cloudflared "tunnel --no-autoupdate --config `"$config`" --protocol $protocol --url http://127.0.0.1:$port" -WindowStyle Hidden -PassThru `
            -RedirectStandardOutput (Join-Path $work 'tunnel-out.log') -RedirectStandardError $tunnelLog
        Save-Processes @($server, $tunnel)
        $found = $null
        foreach ($try in 1..50) {
            Start-Sleep -Milliseconds 500
            if ($tunnel.HasExited) { break }
            $text = [string](Get-Content $tunnelLog -Raw -ErrorAction SilentlyContinue)
            $found = [regex]::Match($text, 'https://[a-z0-9]+(-[a-z0-9]+)+\.trycloudflare\.com').Value
            if ($found -and $text -match 'Registered tunnel connection') { $link = $found; break }
            # Bình thường link có sau khoảng 5 giây.
            if (-not $found -and $try -ge 30) { break }
        }
        if ($link) { break }
        Write-Host 'Cloudflare chưa trả lời, thử lại...'
        if (-not $tunnel.HasExited) { Stop-Process -InputObject $tunnel -Force; $tunnel.WaitForExit(5000) | Out-Null }
        Copy-Item $tunnelLog (Join-Path $work 'tunnel-lan-truoc.log') -Force
    }
    if (-not $link) { Stop-Khach; throw "Đã thử 4 lần mà không mở được link. Đổi sang mạng khác (ví dụ 4G) rồi chạy lại. Chi tiết: $tunnelLog" }
    Write-Host 'Đã có link, đang chờ link mở được...'
    $ready = $false
    foreach ($try in 1..20) {
        Start-Sleep -Seconds 2
        & curl.exe -s -f -m 5 -o NUL "$link/api/operations/health"
        if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    }
    Set-Content $linkFile $link -Encoding ascii
    Write-Host ''
    Write-Host "LINK CHO KHÁCH: $link" -ForegroundColor Green
    if (-not $ready) { Write-Warning 'Máy này chưa mở được link. Đợi thêm một phút rồi thử; nếu vẫn không được thì tắt và bật lại.' }
    Write-Host 'Giữ laptop mở và có mạng. Tắt rồi bật lại thì link sẽ đổi.'
}

New-Item $work -ItemType Directory -Force | Out-Null
switch ($Lam) {
    'tat' { Stop-Khach; Write-Host 'Đã tắt link và bản khách.' }
    'dong-goi' { Stop-Khach; Build-Khach $api; Write-Host 'Đã đóng gói. Chạy "bat" để lấy link mới.' }
    'may-chu' { Export-MayChu }
    'ket-noi' { Set-KetNoi }
    'dat-lai-web' { Reset-Web }
    'dat-lai' {
        # Kết nối cũ của API tự nối lại, nên link đang mở vẫn dùng tiếp được.
        Reset-Database
        Write-Host 'Đã đặt lại dữ liệu bản khách.'
    }
    'bat' {
        Stop-Khach
        if (-not (Test-Path (Join-Path $api 'wwwroot\index.html'))) { Build-Khach $api }
        $exists = & sqlcmd -S 'lpc:.\SQLEXPRESS' -E -C -b -h -1 -W -Q "SET NOCOUNT ON; SELECT COUNT(*) FROM sys.databases WHERE name=N'$guestDb'"
        if ("$exists".Trim() -ne '1') { Reset-Database }
        Start-Khach
    }
}
