@echo off
chcp 65001 >nul
set "APP_DIR=%~dp0"
if "%APP_DIR:~-1%"=="\" set "APP_DIR=%APP_DIR:~0,-1%"
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Startup')) '口喷区区.lnk')); $s.TargetPath='%APP_DIR%\node_modules\electron\dist\electron.exe'; $s.Arguments='. --hidden'; $s.WorkingDirectory='%APP_DIR%'; $s.IconLocation='%APP_DIR%\assets\icon.ico,0'; $s.Description='开机静默启动口喷区区至右下角托盘'; $s.Save(); Write-Host '已开启开机自启（静默常驻右下角托盘）'"
pause
