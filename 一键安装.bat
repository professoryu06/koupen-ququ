@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion

set "APP_DIR=%~dp0"
if "%APP_DIR:~-1%"=="\" set "APP_DIR=%APP_DIR:~0,-1%"
cd /d "%APP_DIR%"

echo ========================================================
echo   口喷区区（口喷蛐蛐 / QuQu）Windows 一键全自动安装脚本
echo   安装目录: %APP_DIR%
echo   (模型、依赖、用户数据全部留在当前目录，不占 C 盘!)
echo ========================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 未检测到 Node.js，请先安装 Node.js 18+ : https://nodejs.org/
  pause
  exit /b 1
)

where pnpm >nul 2>nul
if errorlevel 1 (
  echo [1/6] 未检测到 pnpm，正在自动全局安装 pnpm...
  call npm install -g pnpm
)

where uv >nul 2>nul
if errorlevel 1 (
  echo [2/6] 未检测到 uv，正在自动安装 uv（用于管理隔离的 Python 3.11）...
  powershell -NoProfile -ExecutionPolicy ByPass -Command "irm https://astral.sh/uv/install.ps1 | iex"
  set "PATH=%USERPROFILE%\.local\bin;%PATH%"
)

echo.
echo [3/6] 正在安装前端与 Electron 36.5.0 预编译依赖（无需 Visual Studio）...
call pnpm install --ignore-scripts
if errorlevel 1 (
  echo [错误] pnpm install 失败，请检查网络后重试。
  pause
  exit /b 1
)

powershell -NoProfile -Command "$ErrorActionPreference='Stop'; Set-Location '%APP_DIR%'; Push-Location (Resolve-Path 'node_modules\.pnpm\electron@*\node_modules\electron'); node install.js; Pop-Location; Push-Location (Resolve-Path 'node_modules\.pnpm\ffmpeg-static@*\node_modules\ffmpeg-static'); if (Test-Path install.js) { node install.js }; Pop-Location; Push-Location (Resolve-Path 'node_modules\.pnpm\better-sqlite3@*\node_modules\better-sqlite3'); npx --no-install prebuild-install --runtime=electron --target=36.5.0 --tag-prefix=v; Pop-Location"
if errorlevel 1 (
  echo [错误] Electron 或 better-sqlite3 预编译二进制下载失败，请检查网络。
  pause
  exit /b 1
)

echo.
echo [4/6] 正在构建前端界面...
call pnpm run build:renderer
if errorlevel 1 (
  echo [错误] 前端构建失败。
  pause
  exit /b 1
)

echo.
echo [5/6] 正在初始化 Python 3.11 虚拟环境并下载 FunASR 语音模型（约 1.1 GB，保存在 .\models）...
call uv sync
if errorlevel 1 (
  echo [错误] uv sync 失败，请检查网络或确认 uv 已在 PATH 中。
  pause
  exit /b 1
)

set "MODELSCOPE_CACHE=%APP_DIR%\models"
call uv run python download_models.py
if errorlevel 1 (
  echo [错误] FunASR 模型下载失败，请检查 modelscope.cn 连通性后重试。
  pause
  exit /b 1
)

echo.
echo [6/6] 正在准备配置文件、桌面快捷方式与开机静默自启...
if not exist "%APP_DIR%\.env" (
  if exist "%APP_DIR%\.env.example" (
    copy "%APP_DIR%\.env.example" "%APP_DIR%\.env" >nul
    echo 已自动生成 .env 配置文件，请用记事本打开填入你的 AI_API_KEY！
  )
)

powershell -NoProfile -Command "$sh=New-Object -ComObject WScript.Shell; $d=Join-Path ([Environment]::GetFolderPath('Desktop')) '口喷区区.lnk'; $s1=$sh.CreateShortcut($d); $s1.TargetPath='%APP_DIR%\node_modules\electron\dist\electron.exe'; $s1.Arguments='.'; $s1.WorkingDirectory='%APP_DIR%'; $s1.IconLocation='%APP_DIR%\assets\icon.ico,0'; $s1.Description='口喷区区（口喷蛐蛐 / QuQu）'; $s1.Save(); $st=Join-Path ([Environment]::GetFolderPath('Startup')) '口喷区区.lnk'; $s2=$sh.CreateShortcut($st); $s2.TargetPath='%APP_DIR%\node_modules\electron\dist\electron.exe'; $s2.Arguments='. --hidden'; $s2.WorkingDirectory='%APP_DIR%'; $s2.IconLocation='%APP_DIR%\assets\icon.ico,0'; $s2.Description='开机静默启动口喷区区至右下角托盘'; $s2.Save(); Write-Host '已创建桌面快捷方式与开机静默自启！'"

echo.
echo ========================================================
echo   安装完成！
echo   1. 请打开本目录的 .env 填入你的 AI_API_KEY（或在软件设置页填写）
echo   2. 双击桌面【口喷区区】图标即可启动，点右上角 — 收进右下角托盘
echo   3. 单按 Alt = 日常对话 | 单按 左Ctrl = AI编程提示词
echo ========================================================
pause
