@echo off
cd /d "%~dp0"
if not exist .env (
  copy .env.example .env >nul
  notepad .env
)
if not exist .venv\Scripts\python.exe (
  py -3 -m venv .venv || (
    if not exist "%LOCALAPPDATA%\Programs\Python\Python312\python.exe" goto done
    "%LOCALAPPDATA%\Programs\Python\Python312\python.exe" -m venv .venv || goto done
  )
)
.venv\Scripts\python.exe -m pip install -r requirements.txt || goto done
.venv\Scripts\python.exe bot.py
:done
pause
