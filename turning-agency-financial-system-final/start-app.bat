@echo off
setlocal EnableExtensions
cd /d "%~dp0"

echo ================================================
echo   Turning Agency Financial OS - Startup
echo ================================================
echo.

where node >nul 2>nul
if errorlevel 1 goto missing_node

where pnpm >nul 2>nul
if errorlevel 1 goto install_pnpm

goto dependencies

:install_pnpm
echo pnpm was not found. Installing pnpm now...
call npm install --global pnpm
if errorlevel 1 goto pnpm_failed

goto dependencies

:dependencies
if exist node_modules goto environment

echo Installing project dependencies. This may take a few minutes...
call pnpm install
if errorlevel 1 goto install_failed

goto environment

:environment
if exist .env goto launch
copy /Y .env.example .env >nul
echo Created local .env configuration.

goto launch

:launch
echo.
echo Starting the app at http://localhost:3000
echo Keep this window open while using the app.
echo.
start "Turning Agency Financial OS Browser" http://localhost:3000
set "NODE_ENV=development"
call pnpm exec tsx watch server/_core/index.ts
if errorlevel 1 goto server_failed
exit /b 0

:missing_node
echo ERROR: Node.js was not found.
echo Install Node.js 22 or newer from https://nodejs.org/
goto pause_error

:pnpm_failed
echo ERROR: pnpm could not be installed.
echo Try opening Command Prompt as Administrator and run: npm install --global pnpm
goto pause_error

:install_failed
echo ERROR: Project dependencies could not be installed.
echo Check your internet connection, then run this file again.
goto pause_error

:server_failed
echo ERROR: The app server stopped unexpectedly.
echo The message above explains the problem.
goto pause_error

:pause_error
echo.
echo Press any key to close this window.
pause >nul
exit /b 1
