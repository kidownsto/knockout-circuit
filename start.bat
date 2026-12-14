@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ======================================================
echo   서바이벌 8인의 전장 (Knockout Circuit) 서버 시작
echo ======================================================
if exist ".venv\Scripts\python.exe" (
    ".venv\Scripts\python.exe" run.py
) else (
    python run.py
)
pause
