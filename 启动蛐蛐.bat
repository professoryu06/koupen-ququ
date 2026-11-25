@echo off
chcp 65001 >nul
set "APP_DIR=%~dp0"
if "%APP_DIR:~-1%"=="\" set "APP_DIR=%APP_DIR:~0,-1%"
cd /d "%APP_DIR%"
set "MODELSCOPE_CACHE=%APP_DIR%\models"
start "" "%APP_DIR%\node_modules\electron\dist\electron.exe" "%APP_DIR%"
