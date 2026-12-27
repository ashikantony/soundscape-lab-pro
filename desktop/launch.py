"""Cross-platform desktop source launcher. Use --browser without pywebview."""
import argparse
import importlib.util
import os
from pathlib import Path
from http.server import ThreadingHTTPServer
import threading
import webbrowser

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("--browser", action="store_true")
parser.add_argument("--port", type=int, default=0)
args = parser.parse_args()
os.environ["PORT"] = str(args.port)
spec = importlib.util.spec_from_file_location("voice_server", ROOT / "backend" / "local-voice-server.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
server = ThreadingHTTPServer(("127.0.0.1", args.port), module.Handler)
module.PORT = server.server_address[1]
url = f"http://127.0.0.1:{module.PORT}/"
started = False
try:
    if args.browser:
        print(f"Soundscape Lab: {url}", flush=True)
        webbrowser.open(url)
        server.serve_forever()
    else:
        import webview
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        started = True
        webview.settings["ALLOW_DOWNLOADS"] = True
        webview.create_window("Soundscape Lab", url, width=1280, height=850, min_size=(760, 550))
        webview.start()
finally:
    if started:
        server.shutdown()
    server.server_close()
