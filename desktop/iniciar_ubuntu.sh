#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

if ! command -v python3 >/dev/null 2>&1; then
  echo "Python 3 nao encontrado. Instale com: sudo apt update && sudo apt install -y python3 python3-venv python3-tk"
  exit 1
fi

if ! python3 -c "import tkinter" >/dev/null 2>&1; then
  echo "Tkinter nao encontrado. Instale com: sudo apt update && sudo apt install -y python3-tk"
  exit 1
fi

if [ ! -d ".venv" ]; then
  echo "Criando ambiente virtual Python em .venv..."
  python3 -m venv .venv
fi

# shellcheck disable=SC1091
source .venv/bin/activate
python -m pip install --upgrade pip >/dev/null
pip install -r desktop/requirements.txt "pywebview[qt]" PyQt6 PyQt6-WebEngine

if [ ! -f "dist/index.html" ]; then
  echo "Gerando build web do VozNota..."
  npm install --no-audit --no-fund --legacy-peer-deps
  npm run build
fi

echo "Iniciando VozNota Desktop no Ubuntu..."
python desktop/voznota_desktop.py
