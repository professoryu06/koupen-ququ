@echo off
chcp 65001 >nul
powershell -NoProfile -Command "foreach($n in @('口喷区区.lnk','蛐蛐.lnk')){ $p=Join-Path ([Environment]::GetFolderPath('Startup')) $n; if(Test-Path $p){ Remove-Item -Force $p; Write-Host ('已关闭开机自启: ' + $n) } }"
pause
