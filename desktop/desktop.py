"""Windows desktop entry point for Soundscape Lab."""
import ctypes
import importlib.util
import logging
import os
from pathlib import Path
import threading
from http.server import ThreadingHTTPServer

ROOT = Path(__file__).resolve().parent
DATA = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "SoundscapeLab"
DATA.mkdir(parents=True, exist_ok=True)
logging.basicConfig(filename=DATA / "desktop.log", level=logging.INFO,
                    format="%(asctime)s %(levelname)s %(message)s")
os.environ["PORT"] = "18765"


def main():
    import webview
    server_path = ROOT / "local-voice-server.py"
    if not server_path.is_file():
        server_path = ROOT.parent / "backend" / "local-voice-server.py"
    spec = importlib.util.spec_from_file_location("voice_server", server_path)
    server_module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(server_module)
    server = ThreadingHTTPServer(("127.0.0.1", server_module.PORT), server_module.Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        webview.settings["ALLOW_DOWNLOADS"] = True
        webview.create_window("Soundscape Lab", "http://127.0.0.1:18765/",
                              width=1280, height=850, min_size=(760, 550))
        webview.start(gui="edgechromium", private_mode=False, storage_path=str(DATA / "WebView"))
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    try:
        main()
    except Exception:
        logging.exception("Desktop startup failed")
        ctypes.windll.user32.MessageBoxW(
            None, f"Soundscape Lab could not start. See {DATA / 'desktop.log'}.",
            "Soundscape Lab", 0x10)
