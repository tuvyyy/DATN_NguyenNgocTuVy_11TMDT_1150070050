$ErrorActionPreference = 'Stop'
foreach ($level in 'User','Machine') {
    if ([Environment]::GetEnvironmentVariable('ConnectionStrings__DefaultConnection', $level)) {
        Write-Warning "ConnectionStrings__DefaultConnection exists at $level level. Ignoring it for this session."
    }
}
if (Test-Path Env:ConnectionStrings__DefaultConnection) {
    Remove-Item Env:ConnectionStrings__DefaultConnection
}
$env:Clinic__CtReviewerIds = '6'
Push-Location (Split-Path $PSScriptRoot)
try {
    dotnet run --project Backend/Clinic.Api --launch-profile https
} finally {
    Pop-Location
}
