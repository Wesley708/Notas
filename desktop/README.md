# VozNota Desktop (Python + Multi-Monitor)

Aplicativo nativo para desktop em Python que abre o VozNota em uma janela própria (sem depender do navegador) e permite capturar **todos os monitores conectados ao mesmo tempo** com seleção por arraste, sem popups nativos do Chrome.

## Onde baixar o executável pronto (Ubuntu e Windows)

1. Envie as alterações do projeto para o seu repositório no **GitHub**.
2. No GitHub, abra a aba **Actions** e clique no workflow **Gerar VozNota Desktop (Ubuntu e Windows)**.
3. Clique na execução mais recente (com ícone verde) e role até **Artifacts**:
   - **Ubuntu / Linux**: baixe `VozNota-Ubuntu-Desktop`, extraia o `.zip`, dê permissão e execute:
     ```bash
     chmod +x VozNota
     ./VozNota
     ```
   - **Windows**: baixe `VozNota-Windows-Desktop`, extraia o `.zip` e abra `VozNota.exe`.

> **Dica no Ubuntu (duas telas):** a captura panorâmica multi-monitor funciona melhor na sessão **Ubuntu on Xorg**. Caso use Wayland, instale `gnome-screenshot` (`sudo apt install gnome-screenshot`) como alternativa.

## Como rodar pelo código-fonte no Ubuntu

```bash
sudo apt update && sudo apt install -y python3-tk python3-venv
bash desktop/iniciar_ubuntu.sh
```

## Como rodar no Windows

1. Tenha **Python 3.10+** instalado (`https://www.python.org/downloads/`).
2. Dê dois cliques em `desktop/iniciar_windows.bat`.

## Usar apenas a ponte multi-tela com o site no navegador

Se quiser abrir o VozNota pelo navegador (inclusive no GitHub Pages) mas capturar as duas telas usando Python:

```bash
python3 desktop/voznota_desktop.py --agent
```
