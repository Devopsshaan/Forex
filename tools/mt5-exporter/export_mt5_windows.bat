@echo off
setlocal enabledelayedexpansion
echo ========================================================================
echo   FOREX EMPIRE 3.4 - Windows MT5 Demo Read-Only Tick Acquisition
echo   LIVE REAL-MONEY EXECUTION: DISABLED (READ-ONLY EXPORT)
echo ========================================================================
echo.

where python >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Python 3.10+ (64-bit) not found in PATH.
  pause
  exit /b 1
)

if "%~1"=="" (
  set "MONTHS=18"
) else (
  set "MONTHS=%~1"
)

echo [1/4] Checking MetaTrader5 Python package...
python -c "import MetaTrader5" >nul 2>nul
if errorlevel 1 (
  echo Installing MetaTrader5 package...
  python -m pip install -r "%~dp0requirements.txt"
  if errorlevel 1 exit /b 1
)

echo.
echo [2/4] Exporting XAUUSD and EURUSD ticks in %MONTHS% monthly UTC batches (resumable)...
python "%~dp0export_mt5_ticks.py" --symbols XAUUSD,EURUSD --months %MONTHS% --out "%~dp0..\..\mt5_exports"
if errorlevel 1 (
  echo [ERROR] MT5 export failed. Check that MT5 desktop terminal is open and logged into a DEMO account.
  pause
  exit /b 1
)

echo.
echo [3/4] Importing exported ticks & contract specs into FOREX EMPIRE SQLite...
if exist "%~dp0..\..\mt5_exports\XAUUSD_mt5_ticks.tsv" (
  call npx tsx "%~dp0..\..\scripts\import-dukascopy-or-mt5.ts" --file "%~dp0..\..\mt5_exports\XAUUSD_mt5_ticks.tsv" --symbol XAUUSD --meta "%~dp0..\..\mt5_exports\XAUUSD_provenance.json" --tf M5
)
if exist "%~dp0..\..\mt5_exports\EURUSD_mt5_ticks.tsv" (
  call npx tsx "%~dp0..\..\scripts\import-dukascopy-or-mt5.ts" --file "%~dp0..\..\mt5_exports\EURUSD_mt5_ticks.tsv" --symbol EURUSD --meta "%~dp0..\..\mt5_exports\EURUSD_provenance.json" --tf M5
)

echo.
echo [4/4] Running gated 36-strategy broker tick validation...
call npx tsx "%~dp0..\..\scripts\run-broker-tick-validation.ts"
echo.
echo Done. Review reports\BROKER-DATA-QUALITY-3.4.md and reports\BROKER-TICK-VALIDATION-RESULTS.md.
pause
