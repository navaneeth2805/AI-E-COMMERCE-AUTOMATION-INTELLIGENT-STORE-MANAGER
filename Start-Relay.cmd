@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
 echo Install Node.js 24.12 or later in the 24.x release line and open this launcher again.
 pause
 exit /b 1
)
node --env-file-if-exists=.env server/main.ts
if errorlevel 1 pause
