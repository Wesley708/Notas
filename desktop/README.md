# VozNota Desktop (Python + Multi-Monitor)

Aplicativo nativo para desktop em Python que abre o VozNota em uma janela própria (sem depender do navegador) e permite capturar **todos os monitores conectados ao mesmo tempo** com seleção por arraste, sem popups nativos do Chrome.

## Como rodar no Windows / Linux / macOS

1. Tenha **Python 3.10+** instalado (`https://www.python.org/downloads/`).
2. No Windows, dê dois cliques em `desktop/iniciar_windows.bat` **ou** execute no terminal:

```bash
npm install --no-audit --no-fund --legacy-peer-deps
npm run build
pip install -r desktop/requirements.txt
python desktop/voznota_desktop.py
```

## Usar apenas a ponte multi-tela com o site no navegador

Se quiser abrir o VozNota pelo navegador (inclusive no GitHub Pages) mas capturar as duas telas usando Python:

```bash
python desktop/voznota_desktop.py --agent
```

## Gerar executável `VozNota.exe` (Windows)

```bash
pip install pyinstaller
pyinstaller --noconfirm --onefile --windowed --name VozNota --add-data "dist;dist" desktop/voznota_desktop.py
```

O executável será gerado em `dist/VozNota.exe`. Também há um workflow automático em `.github/workflows/build-desktop.yml`.
