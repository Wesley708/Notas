@echo off
setlocal
cd /d "%~dp0.."

where python >nul 2>nul
if errorlevel 1 (
  echo Python nao encontrado. Baixe e instale em https://www.python.org/downloads/
  echo Marque a opcao "Add Python to PATH" na instalacao.
  pause
  exit /b 1
)

if not exist ".venv" (
  echo Criando ambiente Python...
  python -m venv .venv
)

call .venv\Scripts\activate.bat
python -m pip install --upgrade pip >nul
pip install -r desktop\requirements.txt

if not exist "dist\index.html" (
  echo Gerando build web do VozNota...
  call npm install --no-audit --no-fund --legacy-peer-deps
  call npm run build
)

echo Iniciando VozNota Desktop com captura de multiplos monitores...
python desktop\voznota_desktop.py
