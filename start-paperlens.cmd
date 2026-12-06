@echo off
setlocal
cd /d "%~dp0"
if not exist "dist\index.html" (
  echo PaperLens frontend has not been built. Run: npm run build
  pause
  exit /b 1
)
start "" pyw -3 "%~dp0launcher.pyw"
