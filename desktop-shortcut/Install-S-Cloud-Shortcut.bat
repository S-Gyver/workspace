@echo off
title S-Cloud Desktop Shortcut Installer
echo ============================================
echo   Creating S-Cloud Desktop Shortcut...
echo ============================================

set "TARGET_URL=https://s-gyver.github.io/workspace/#/drive"
set "ICON_DIR=%LOCALAPPDATA%\S-Cloud"
set "ICON_FILE=%ICON_DIR%\s-cloud-v2.ico"
set "LOCAL_ICO=%~dp0s-cloud.ico"

if not exist "%ICON_DIR%" mkdir "%ICON_DIR%"

if exist "%LOCAL_ICO%" (
  copy /Y "%LOCAL_ICO%" "%ICON_FILE%" >nul
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -Command "try { Invoke-WebRequest -Uri 'https://s-gyver.github.io/workspace/s-cloud.ico' -OutFile '%ICON_FILE%' -UseBasicParsing } catch {}"
)

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$url = '%TARGET_URL%';" ^
  "$ico = '%ICON_FILE%';" ^
  "$desktop = [Environment]::GetFolderPath('Desktop');" ^
  "$lnkPath = Join-Path $desktop 'S-Cloud.lnk';" ^
  "$ws = New-Object -ComObject WScript.Shell;" ^
  "$sc = $ws.CreateShortcut($lnkPath);" ^
  "$chrome = @(\"$env:ProgramFiles\Google\Chrome\Application\chrome.exe\", \"${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe\", \"$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe\") | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1;" ^
  "$edge = @(\"${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe\", \"$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe\") | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1;" ^
  "if ($chrome) { $sc.TargetPath = $chrome; $sc.Arguments = \"--app=$url\" } elseif ($edge) { $sc.TargetPath = $edge; $sc.Arguments = \"--app=$url\" } else { $sc.TargetPath = $url }" ^
  "if (Test-Path $ico) { $sc.IconLocation = \"$ico,0\" }" ^
  "$sc.Description = 'S-Cloud Drive Portal';" ^
  "$sc.Save();"

echo.
echo [OK] S-Cloud icon has been created on your Desktop!
echo.
timeout /t 2 >nul
