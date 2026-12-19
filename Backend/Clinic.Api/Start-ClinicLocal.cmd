@echo off
setlocal
cd /d "%~dp0" || exit /b 1
rem Build current sources before starting. Keep the existing local database unchanged at startup.
dotnet run --project "Clinic.Api.csproj" --launch-profile https -- --SkipDatabaseBootstrap=true
if errorlevel 1 pause
