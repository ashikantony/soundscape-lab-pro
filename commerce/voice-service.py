"""Private Kokoro inference adapter. Put behind an HTTPS reverse proxy."""
import hmac
import importlib.util
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import threading

secret = os.environ.get("VOICE_SERVICE_TOKEN", "")
if len(secret) < 32:
    raise SystemExit("Set VOICE_SERVICE_TOKEN to a random secret of at least 32 characters.")
spec = importlib.util.spec_from_file_location(
    "voice_server", Path(__file__).resolve().parents[1] / "backend" / "local-voice-server.py")
voice = importlib.util.module_from_spec(spec)
spec.loader.exec_module(voice)
slots = threading.BoundedSemaphore(1)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, status, content=b"", content_type="application/json"):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(content)

    def do_POST(self):
        if self.path != "/synthesize" or not hmac.compare_digest(
                self.headers.get("Authorization", ""), "Bearer " + secret):
            return self.reply(403)
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 16384:
                return self.reply(413)
            data = json.loads(self.rfile.read(length))
            text, name = data["text"], data["voice"]
            if not isinstance(text, str) or not text.strip() or len(text) > 2000:
                return self.reply(400)
            voice.resolve_voice(name)
        except (ValueError, KeyError, TypeError):
            return self.reply(400)
        if not slots.acquire(blocking=False):
            return self.reply(429)
        try:
            audio = voice.generate(text, name)
            self.reply(200, audio, "audio/wav")
        except Exception:
            self.reply(503)
        finally:
            slots.release()


if __name__ == "__main__":
    ThreadingHTTPServer((os.environ.get("VOICE_BIND", "127.0.0.1"),
                         int(os.environ.get("VOICE_PORT", "8091"))), Handler).serve_forever()
