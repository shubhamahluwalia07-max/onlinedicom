@echo off
title DicomOnline Launcher
setlocal enabledelayedexpansion

:: Change to the directory of this batch script
cd /d "%~dp0"

:: Aesthetic Header
echo ==========================================================
echo           DicomOnline - Local Development Server          
echo ==========================================================
echo.

:: Check Node.js installation
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js is not installed or not in PATH.
    echo Please install Node.js from https://nodejs.org/ and try again.
    echo.
    pause
    exit /b 1
)

:: Check npm installation
where npm >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] npm is not installed or not in PATH.
    echo Please ensure npm is installed with Node.js.
    echo.
    pause
    exit /b 1
)

:: Check if node_modules exists, run npm install if not
if not exist node_modules (
    echo [INFO] node_modules directory not found. Installing dependencies...
    call npm install
    if !errorlevel! neq 0 (
        echo [ERROR] npm install failed. Please check your internet connection.
        pause
        exit /b 1
    )
    echo [INFO] Dependencies installed successfully.
    echo.
)

:: Start Vite Development Server
echo [INFO] Starting DicomOnline application...
echo [INFO] Press Ctrl+C in this window to stop the server.
echo.

:: Run npm run dev with the --open flag to launch the browser automatically
call npm run dev -- --open

if %errorlevel% neq 0 (
    echo [ERROR] The development server failed to start.
    pause
    exit /b 1
)

pause
