@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Please install Node.js from https://nodejs.org first. & pause & exit /b)
start "" http://localhost:3000
node server.js
pause
