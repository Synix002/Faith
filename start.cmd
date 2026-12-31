@echo off
cd /d "%~dp0"
if not exist node_modules\nsfwjs call npm.cmd ci --ignore-scripts
node server.cjs
pause


