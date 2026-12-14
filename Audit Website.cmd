@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
 echo Please install Node.js 24 LTS from https://nodejs.org and reopen this file.
 pause
 exit /b 1
)
if not exist "node_modules\.bin\tsc.cmd" (
 call npm ci --ignore-scripts
 if errorlevel 1 goto failed
)
call npm run build
if errorlevel 1 goto failed
call npm run browser
if errorlevel 1 goto failed
node dist/cli.js ui --open
if errorlevel 1 goto failed
exit /b 0
:failed
echo Could not start the website check. See the error above.
pause
exit /b 1
