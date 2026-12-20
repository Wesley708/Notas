"""
VozNota Desktop — Aplicativo nativo em Python com captura panorâmica de múltiplos monitores.

Modos de uso:
  1) Aplicativo desktop completo (padrão):
       python desktop/voznota_desktop.py
  2) Apenas agente local de captura multi-tela para usar com o navegador (GitHub Pages):
       python desktop/voznota_desktop.py --agent
"""

from __future__ import annotations

import argparse
import base64
import ctypes
import http.server
import io
import json
import os
import shutil
import socketserver
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
from pathlib import Path
from typing import Any, Callable

if sys.platform.startswith("linux"):
    # Evita bloqueio de sandbox do QtWebEngine no Ubuntu 24.04+ (AppArmor)
    os.environ.setdefault("QTWEBENGINE_DISABLE_SANDBOX", "1")

try:
    import mss
except ImportError as exc:  # pragma: no cover
    raise SystemExit(
        "Dependência 'mss' ausente. Execute: pip install -r desktop/requirements.txt"
    ) from exc

try:
    from PIL import Image, ImageEnhance, ImageTk
except ImportError as exc:  # pragma: no cover
    raise SystemExit(
        "Dependência 'Pillow' ausente. Execute: pip install -r desktop/requirements.txt"
    ) from exc

import tkinter as tk

try:
    import webview
except ImportError:
    webview = None


BRIDGE_HOST = "127.0.0.1"
BRIDGE_PORT = 47821
MAX_SAVED_DIMENSION = 1600
SAVED_JPEG_QUALITY = 88
MIN_SELECTION_PX = 12
UI_FONT = (
    "Segoe UI"
    if sys.platform == "win32"
    else ("Ubuntu" if sys.platform.startswith("linux") else "Helvetica")
)


def get_storage_dir() -> Path:
    """Retorna pasta persistente para manter notas/configurações entre sessões do app desktop."""
    if sys.platform == "win32":
        base = Path(os.environ.get("APPDATA") or (Path.home() / "AppData" / "Roaming"))
    elif sys.platform == "darwin":
        base = Path.home() / "Library" / "Application Support"
    else:
        base = Path(os.environ.get("XDG_DATA_HOME") or (Path.home() / ".local" / "share"))
    target = base / "VozNota"
    target.mkdir(parents=True, exist_ok=True)
    return target


def enable_dpi_awareness() -> None:
    """Garante coordenadas 1:1 em pixels físicos entre múltiplos monitores no Windows."""
    if sys.platform != "win32":
        return
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)  # PROCESS_PER_MONITOR_DPI_AWARE
    except Exception:
        try:
            ctypes.windll.user32.SetProcessDPIAware()
        except Exception:
            pass


def resolve_dist_dir() -> Path:
    """Encontra a pasta dist/ gerada pelo Vite (inclusive dentro do executável PyInstaller)."""
    meipass = getattr(sys, "_MEIPASS", None)
    if meipass:
        bundled = Path(meipass) / "dist"
        if bundled.exists():
            return bundled

    repo_dist = Path(__file__).resolve().parent.parent / "dist"
    if repo_dist.exists():
        return repo_dist

    cwd_dist = Path.cwd() / "dist"
    if cwd_dist.exists():
        return cwd_dist

    return repo_dist


def encode_pil_as_note_image(pil_img: Image.Image) -> dict[str, Any]:
    """Redimensiona se necessário e devolve payload pronto para o VozNota."""
    rgb_img = pil_img.convert("RGB")
    width, height = rgb_img.size

    if width > MAX_SAVED_DIMENSION or height > MAX_SAVED_DIMENSION:
        ratio = min(MAX_SAVED_DIMENSION / width, MAX_SAVED_DIMENSION / height)
        new_w = max(1, round(width * ratio))
        new_h = max(1, round(height * ratio))
        rgb_img = rgb_img.resize((new_w, new_h), Image.Resampling.LANCZOS)
        width, height = rgb_img.size

    buf = io.BytesIO()
    rgb_img.save(buf, format="JPEG", quality=SAVED_JPEG_QUALITY, optimize=True)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    time_tag = time.strftime("%H-%M-%S")

    return {
        "ok": True,
        "dataUrl": f"data:image/jpeg;base64,{b64}",
        "width": width,
        "height": height,
        "name": f"print-telas-{time_tag}.jpg",
    }


def grab_all_monitors() -> tuple[Image.Image, dict[str, int]]:
    """Captura toda a área virtual combinada de todos os monitores conectados."""
    try:
        with mss.mss() as sct:
            virtual = dict(sct.monitors[0])
            raw = sct.grab(virtual)
            full_img = Image.frombytes("RGB", raw.size, raw.bgra, "raw", "BGRX")
            return full_img, virtual
    except Exception as mss_exc:
        if not sys.platform.startswith("linux"):
            raise mss_exc

        # Fallback para sessões Wayland no Ubuntu (quando XGetImage não está disponível)
        tmp_fd, tmp_path_str = tempfile.mkstemp(suffix=".png", prefix="voznota_cap_")
        os.close(tmp_fd)
        tmp_path = Path(tmp_path_str)
        try:
            commands = []
            if shutil.which("grim"):
                commands.append(["grim", str(tmp_path)])
            if shutil.which("gnome-screenshot"):
                commands.append(["gnome-screenshot", "-f", str(tmp_path)])
            if shutil.which("spectacle"):
                commands.append(["spectacle", "-b", "-n", "-o", str(tmp_path)])

            for cmd in commands:
                proc = subprocess.run(cmd, capture_output=True, timeout=10)
                if proc.returncode == 0 and tmp_path.exists() and tmp_path.stat().st_size > 0:
                    with Image.open(tmp_path) as loaded:
                        img = loaded.convert("RGB")
                    return img, {
                        "left": 0,
                        "top": 0,
                        "width": img.width,
                        "height": img.height,
                    }
        finally:
            try:
                tmp_path.unlink(missing_ok=True)
            except Exception:
                pass

        raise RuntimeError(
            "Não foi possível capturar a tela no Ubuntu. Se estiver usando Wayland, "
            "instale 'gnome-screenshot' ou entre na sessão 'Ubuntu on Xorg'."
        ) from mss_exc


def run_dual_monitor_selector(
    hide_window: Callable[[], None] | None = None,
    restore_window: Callable[[], None] | None = None,
) -> dict[str, Any]:
    """
    Minimiza opcionalmente a janela do VozNota, captura TODOS os monitores e abre
    um seletor visual transparente/congelado abrangendo todas as telas para arrastar e recortar.
    """
    if hide_window:
        try:
            hide_window()
            time.sleep(0.22)
        except Exception:
            pass

    try:
        full_img, virtual = grab_all_monitors()
    except Exception as exc:
        if restore_window:
            restore_window()
        return {"ok": False, "reason": "error", "message": f"Erro ao capturar monitores: {exc}"}

    v_left = int(virtual["left"])
    v_top = int(virtual["top"])
    v_width = int(virtual["width"])
    v_height = int(virtual["height"])

    result: dict[str, Any] = {"ok": False, "reason": "cancelled"}

    root = tk.Tk()
    root.withdraw()
    root.overrideredirect(True)
    root.attributes("-topmost", True)
    root.configure(background="#080B0F", cursor="crosshair")

    x_sign = "+" if v_left >= 0 else ""
    y_sign = "+" if v_top >= 0 else ""
    root.geometry(f"{v_width}x{v_height}{x_sign}{v_left}{y_sign}{v_top}")

    canvas = tk.Canvas(
        root,
        width=v_width,
        height=v_height,
        highlightthickness=0,
        bd=0,
        bg="#080B0F",
    )
    canvas.pack(fill="both", expand=True)

    dimmed_img = ImageEnhance.Brightness(full_img).enhance(0.42)
    dim_photo = ImageTk.PhotoImage(dimmed_img, master=root)
    canvas.create_image(0, 0, anchor="nw", image=dim_photo)

    # Faixa discreta de instruções no topo do monitor principal (aprox. x=0 relativo ao virtual)
    banner_x = max(24, (-v_left if v_left < 0 else 0) + 24)
    banner_y = max(18, (-v_top if v_top < 0 else 0) + 18)
    hint_bg = canvas.create_rectangle(
        banner_x,
        banner_y,
        banner_x + 480,
        banner_y + 38,
        fill="#161A1D",
        outline="#2E363E",
        width=1,
    )
    hint_text = canvas.create_text(
        banner_x + 16,
        banner_y + 19,
        anchor="w",
        text="Arraste em qualquer tela para selecionar  •  Enter confirmar  •  Esc cancelar",
        fill="#ECF1F4",
        font=(UI_FONT, 10, "bold"),
    )

    state: dict[str, Any] = {
        "dragging": False,
        "start_x": 0,
        "start_y": 0,
        "sel": None,
        "crop_photo": None,
        "crop_item": None,
        "rect_item": None,
        "badge_bg": None,
        "badge_text": None,
        "dock_frame": None,
    }

    def clear_selection_visuals() -> None:
        for key in ("crop_item", "rect_item", "badge_bg", "badge_text"):
            item_id = state.get(key)
            if item_id is not None:
                canvas.delete(item_id)
                state[key] = None
        state["crop_photo"] = None
        dock = state.get("dock_frame")
        if dock is not None:
            dock.destroy()
            state["dock_frame"] = None

    def close_overlay() -> None:
        try:
            root.grab_release()
        except Exception:
            pass
        root.destroy()

    def commit_capture(full_screen: bool = False) -> None:
        nonlocal result
        if full_screen:
            result = encode_pil_as_note_image(full_img)
            close_overlay()
            return

        sel = state.get("sel")
        if not sel:
            return
        x1, y1, x2, y2 = sel
        if (x2 - x1) < MIN_SELECTION_PX or (y2 - y1) < MIN_SELECTION_PX:
            return
        cropped = full_img.crop((x1, y1, x2, y2))
        result = encode_pil_as_note_image(cropped)
        close_overlay()

    def cancel_capture(_event: Any = None) -> None:
        nonlocal result
        result = {"ok": False, "reason": "cancelled"}
        close_overlay()

    def reset_selection() -> None:
        state["sel"] = None
        clear_selection_visuals()

    def show_action_dock(x1: int, y1: int, x2: int, y2: int) -> None:
        dock = tk.Frame(
            root,
            bg="#1E2429",
            highlightbackground="#2E363E",
            highlightthickness=1,
            padx=8,
            pady=6,
        )

        btn_save = tk.Button(
            dock,
            text="Salvar print",
            command=lambda: commit_capture(False),
            bg="#19B57A",
            fg="#071A12",
            activebackground="#1FA875",
            activeforeground="#071A12",
            relief="flat",
            font=(UI_FONT, 9, "bold"),
            padx=12,
            pady=4,
            cursor="hand2",
        )
        btn_redo = tk.Button(
            dock,
            text="Refazer",
            command=reset_selection,
            bg="#161A1D",
            fg="#ECF1F4",
            activebackground="#232A30",
            activeforeground="#ECF1F4",
            relief="flat",
            font=(UI_FONT, 9),
            padx=10,
            pady=4,
            cursor="hand2",
        )
        btn_full = tk.Button(
            dock,
            text="Todas as telas",
            command=lambda: commit_capture(True),
            bg="#161A1D",
            fg="#ECF1F4",
            activebackground="#232A30",
            activeforeground="#ECF1F4",
            relief="flat",
            font=(UI_FONT, 9),
            padx=10,
            pady=4,
            cursor="hand2",
        )
        btn_cancel = tk.Button(
            dock,
            text="Cancelar",
            command=cancel_capture,
            bg="#161A1D",
            fg="#8B96A1",
            activebackground="#3A1E20",
            activeforeground="#F48A8A",
            relief="flat",
            font=(UI_FONT, 9),
            padx=10,
            pady=4,
            cursor="hand2",
        )

        btn_save.pack(side="left", padx=(0, 6))
        btn_redo.pack(side="left", padx=(0, 6))
        btn_full.pack(side="left", padx=(0, 6))
        btn_cancel.pack(side="left")

        dock.update_idletasks()
        dw = dock.winfo_reqwidth()
        dh = dock.winfo_reqheight()

        dock_x = max(8, min(v_width - dw - 8, x1))
        dock_y = y2 + 10 if (y2 + dh + 18) <= v_height else max(8, y1 - dh - 10)
        dock.place(x=dock_x, y=dock_y)
        state["dock_frame"] = dock

    def update_selection_box(x1: int, y1: int, x2: int, y2: int, show_bright: bool) -> None:
        lx1, lx2 = sorted((max(0, min(v_width, x1)), max(0, min(v_width, x2))))
        ly1, ly2 = sorted((max(0, min(v_height, y1)), max(0, min(v_height, y2))))
        state["sel"] = (lx1, ly1, lx2, ly2)

        if state["rect_item"] is None:
            state["rect_item"] = canvas.create_rectangle(
                lx1, ly1, lx2, ly2, outline="#19B57A", width=2
            )
        else:
            canvas.coords(state["rect_item"], lx1, ly1, lx2, ly2)

        w_px = lx2 - lx1
        h_px = ly2 - ly1
        if show_bright and w_px >= MIN_SELECTION_PX and h_px >= MIN_SELECTION_PX:
            cropped = full_img.crop((lx1, ly1, lx2, ly2))
            crop_photo = ImageTk.PhotoImage(cropped, master=root)
            state["crop_photo"] = crop_photo
            if state["crop_item"] is None:
                state["crop_item"] = canvas.create_image(
                    lx1, ly1, anchor="nw", image=crop_photo
                )
            else:
                canvas.coords(state["crop_item"], lx1, ly1)
                canvas.itemconfigure(state["crop_item"], image=crop_photo)
            canvas.tag_raise(state["rect_item"])

        label = f"{w_px} × {h_px} px"
        by = ly1 - 24 if ly1 >= 28 else ly1 + 6
        bx = lx1 if ly1 >= 28 else lx1 + 6
        if state["badge_bg"] is None:
            state["badge_bg"] = canvas.create_rectangle(
                bx, by, bx + 110, by + 20, fill="#19B57A", outline=""
            )
            state["badge_text"] = canvas.create_text(
                bx + 8,
                by + 10,
                anchor="w",
                text=label,
                fill="#071A12",
                font=(UI_FONT, 9, "bold"),
            )
        else:
            canvas.coords(state["badge_bg"], bx, by, bx + 110, by + 20)
            canvas.coords(state["badge_text"], bx + 8, by + 10)
            canvas.itemconfigure(state["badge_text"], text=label)
        canvas.tag_raise(state["badge_bg"])
        canvas.tag_raise(state["badge_text"])

    def on_press(event: tk.Event) -> None:
        clear_selection_visuals()
        state["dragging"] = True
        state["start_x"] = event.x
        state["start_y"] = event.y
        canvas.itemconfigure(hint_bg, state="hidden")
        canvas.itemconfigure(hint_text, state="hidden")

    def on_drag(event: tk.Event) -> None:
        if not state["dragging"]:
            return
        update_selection_box(
            state["start_x"], state["start_y"], event.x, event.y, show_bright=False
        )

    def on_release(event: tk.Event) -> None:
        if not state["dragging"]:
            return
        state["dragging"] = False
        update_selection_box(
            state["start_x"], state["start_y"], event.x, event.y, show_bright=True
        )
        lx1, ly1, lx2, ly2 = state["sel"]
        if (lx2 - lx1) < MIN_SELECTION_PX or (ly2 - ly1) < MIN_SELECTION_PX:
            reset_selection()
            canvas.itemconfigure(hint_bg, state="normal")
            canvas.itemconfigure(hint_text, state="normal")
            return
        show_action_dock(lx1, ly1, lx2, ly2)

    canvas.bind("<ButtonPress-1>", on_press)
    canvas.bind("<B1-Motion>", on_drag)
    canvas.bind("<ButtonRelease-1>", on_release)
    canvas.bind("<Double-Button-1>", lambda _e: commit_capture(False))
    root.bind("<Escape>", cancel_capture)
    root.bind("<Return>", lambda _e: commit_capture(False))
    root.bind("<Button-3>", cancel_capture)

    root.deiconify()
    root.update_idletasks()
    root.lift()
    root.focus_force()
    try:
        root.grab_set()
    except Exception:
        pass
    root.mainloop()

    if restore_window:
        try:
            restore_window()
        except Exception:
            pass

    return result


class CaptureCoordinator:
    """Serializa capturas para não abrir duas instâncias de tkinter em paralelo."""

    def __init__(
        self,
        hide_window: Callable[[], None] | None = None,
        restore_window: Callable[[], None] | None = None,
    ) -> None:
        self._lock = threading.Lock()
        self.hide_window = hide_window
        self.restore_window = restore_window

    def capture(self, full_screen: bool = False) -> dict[str, Any]:
        with self._lock:
            if full_screen:
                if self.hide_window:
                    try:
                        self.hide_window()
                        time.sleep(0.22)
                    except Exception:
                        pass
                try:
                    img, _ = grab_all_monitors()
                    return encode_pil_as_note_image(img)
                except Exception as exc:
                    return {
                        "ok": False,
                        "reason": "error",
                        "message": f"Erro ao capturar monitores: {exc}",
                    }
                finally:
                    if self.restore_window:
                        try:
                            self.restore_window()
                        except Exception:
                            pass

            return run_dual_monitor_selector(
                hide_window=self.hide_window,
                restore_window=self.restore_window,
            )


class VozNotaHTTPHandler(http.server.SimpleHTTPRequestHandler):
    """Serve o app compilado (dist/) e expõe /api/health e /api/capture com CORS."""

    coordinator: CaptureCoordinator

    def end_headers(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        super().end_headers()

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        return

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.end_headers()

    def _send_json(self, status: int, payload: dict[str, Any]) -> None:
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/health":
            self._send_json(
                200,
                {
                    "ok": True,
                    "app": "VozNota Desktop",
                    "dualMonitorCapture": True,
                },
            )
            return

        if parsed.path == "/api/capture":
            params = urllib.parse.parse_qs(parsed.query)
            full_screen = params.get("full", ["0"])[0] == "1"
            payload = self.coordinator.capture(full_screen=full_screen)
            self._send_json(200, payload)
            return

        super().do_GET()

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/capture":
            params = urllib.parse.parse_qs(parsed.query)
            full_screen = params.get("full", ["0"])[0] == "1"
            payload = self.coordinator.capture(full_screen=full_screen)
            self._send_json(200, payload)
            return

        self._send_json(404, {"ok": False, "reason": "not_found"})


class ReusableTCPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    allow_reuse_address = True
    daemon_threads = True


class PyWebViewAPI:
    """Ponte JavaScript direta dentro da janela nativa do VozNota."""

    def __init__(self, coordinator: CaptureCoordinator) -> None:
        self._coordinator = coordinator

    def capture_dual_monitors(self, full_screen: bool = False) -> dict[str, Any]:
        return self._coordinator.capture(full_screen=full_screen)


def start_local_server(
    dist_dir: Path,
    coordinator: CaptureCoordinator,
) -> tuple[ReusableTCPServer, int]:
    class BoundHandler(VozNotaHTTPHandler):
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            self.coordinator = coordinator
            super().__init__(*args, directory=str(dist_dir), **kwargs)

    # Tenta porta fixa 47821 para preservar localStorage do usuário entre sessões
    for candidate_port in (BRIDGE_PORT, 0):
        try:
            server = ReusableTCPServer((BRIDGE_HOST, candidate_port), BoundHandler)
            actual_port = server.server_address[1]
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            return server, actual_port
        except OSError:
            continue

    raise RuntimeError("Não foi possível iniciar o servidor local do VozNota.")


def main() -> None:
    enable_dpi_awareness()

    parser = argparse.ArgumentParser(description="VozNota Desktop")
    parser.add_argument(
        "--agent",
        action="store_true",
        help="Inicia apenas a ponte local de captura de múltiplos monitores em segundo plano",
    )
    args = parser.parse_args()

    dist_dir = resolve_dist_dir()
    if not args.agent and not (dist_dir / "index.html").exists():
        raise SystemExit(
            "Pasta 'dist/' não encontrada. Execute 'npm run build' antes de abrir o app desktop."
        )

    window_holder: dict[str, Any] = {"window": None}

    def hide_window() -> None:
        win = window_holder["window"]
        if win is not None:
            win.hide()

    def restore_window() -> None:
        win = window_holder["window"]
        if win is not None:
            win.show()

    coordinator = CaptureCoordinator(
        hide_window=hide_window,
        restore_window=restore_window,
    )
    server, port = start_local_server(dist_dir, coordinator)

    if args.agent or webview is None:
        if not args.agent and webview is None:
            print(
                "Aviso: 'pywebview' não instalado; iniciando ponte local multi-tela em "
                f"http://{BRIDGE_HOST}:{port}"
            )
        else:
            print(
                f"VozNota agente multi-tela ativo em http://{BRIDGE_HOST}:{port}"
            )
        try:
            while True:
                time.sleep(1)
        except KeyboardInterrupt:
            server.shutdown()
            return

    api = PyWebViewAPI(coordinator)
    url = f"http://{BRIDGE_HOST}:{port}/"
    window = webview.create_window(
        "VozNota",
        url=url,
        js_api=api,
        width=1120,
        height=760,
        min_size=(420, 560),
        background_color="#161A1D",
    )
    window_holder["window"] = window

    storage_dir = get_storage_dir()
    try:
        try:
            webview.start(private_mode=False, storage_path=str(storage_dir))
        except TypeError:
            webview.start(private_mode=False)
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
