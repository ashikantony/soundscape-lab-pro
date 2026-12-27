"""Loopback-only Soundscape Lab server with local Kokoro inference."""
import io
import json
import os
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent if (HERE.parent / "web" / "index.html").is_file() else HERE
WEB = ROOT / "web" if (ROOT / "web" / "index.html").is_file() else ROOT
PORT = int(os.environ.get("PORT", "8080"))
GROUPS = {
    "en-US": ("a", ["af_heart", "af_alloy", "af_aoede", "af_bella", "af_jessica",
                     "af_kore", "af_nicole", "af_nova", "af_river", "af_sarah", "af_sky",
                     "am_adam", "am_echo", "am_eric", "am_fenrir", "am_liam", "am_michael",
                     "am_onyx", "am_puck", "am_santa"]),
    "en-GB": ("b", ["bf_alice", "bf_emma", "bf_isabella", "bf_lily", "bm_daniel",
                     "bm_fable", "bm_george", "bm_lewis"]),
    "es": ("e", ["ef_dora", "em_alex", "em_santa"]),
    "fr": ("f", ["ff_siwis"]),
    "hi": ("h", ["hf_alpha", "hf_beta", "hm_omega", "hm_psi"]),
    "it": ("i", ["if_sara", "im_nicola"]),
    "ja": ("j", ["jf_alpha", "jf_gongitsune", "jf_nezumi", "jf_tebukuro", "jm_kumo"]),
    "pt-BR": ("p", ["pf_dora", "pm_alex", "pm_santa"]),
    "zh": ("z", ["zf_xiaobei", "zf_xiaoni", "zf_xiaoxiao", "zf_xiaoyi",
                  "zm_yunjian", "zm_yunxi", "zm_yunxia", "zm_yunyang"]),
}
VOICE_MAP = {voice: (language, code) for language, (code, voices) in GROUPS.items() for voice in voices}


def resolve_voice(voice):
    if not isinstance(voice, str):
        raise ValueError("Invalid voice")
    parts = voice.split(",")
    if not 1 <= len(parts) <= 2 or any(p not in VOICE_MAP for p in parts):
        raise ValueError("Invalid voice")
    if any(VOICE_MAP[p] != VOICE_MAP[parts[0]] for p in parts):
        raise ValueError("Blended voices must use the same language group")
    return VOICE_MAP[parts[0]]
PIPELINES = {}
MODEL = None
MODEL_DIR = ROOT / "models" / "Kokoro-82M"
if not MODEL_DIR.is_dir() and (ROOT / "desktop" / "models" / "Kokoro-82M").is_dir():
    MODEL_DIR = ROOT / "desktop" / "models" / "Kokoro-82M"
LOCK = threading.Lock()
RATES = {"neutral": 1.0, "happy": 1.06, "sad": .88, "angry": 1.08,
         "excited": 1.14, "calm": .92, "serious": .94}
FILES = {"/": "index.html", "/index.html": "index.html", "/style.css": "style.css",
         "/app.js": "app.js", "/voice.js": "voice.js", "/audio-tools.js": "audio-tools.js"}
FILES.update({"/" + name: name for name in (
    "theme.css", "shell.js", "icon.svg", "hero-art.svg", "manifest.webmanifest",
    "sw.js", "icon-192.png", "icon-512.png", "studio-dsp.js", "commerce.js", "login.html",
    "preview-ui.wav", "preview-sweep.wav", "preview-impact.wav", "privacy.html", "terms.html")})
MIME = {".wav": "audio/wav", ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
        ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml",
        ".png": "image/png", ".webmanifest": "application/manifest+json"}


def generate(text, voice, segments=None, speed=1.0, volume=1.0):
    global MODEL
    # Serialize inference to avoid multiple model loads and excessive memory use.
    with LOCK:
        import numpy as np
        import soundfile as sf
        from kokoro import KPipeline
        from kokoro.model import KModel
        if MODEL is None:
            config = MODEL_DIR / "config.json"
            weights = MODEL_DIR / "kokoro-v1_0.pth"
            if config.is_file() and weights.is_file():
                MODEL = KModel(repo_id="hexgrad/Kokoro-82M", config=str(config), model=str(weights)).to("cpu").eval()
            else:
                MODEL = KModel(repo_id="hexgrad/Kokoro-82M").to("cpu").eval()
        _, code = resolve_voice(voice)
        if code not in PIPELINES:
            PIPELINES[code] = KPipeline(lang_code=code, model=MODEL)
        chunks = []
        parts = segments or [{"text": text, "emotion": "neutral"}]
        for part in parts:
            if part.get("type") == "pause":
                chunks.append(np.zeros(round(24000 * part["ms"] / 1000), dtype=np.float32))
                continue
            part_voice = part.get("voice") or voice
            _, part_code = resolve_voice(part_voice)
            if part_code not in PIPELINES:
                PIPELINES[part_code] = KPipeline(lang_code=part_code, model=MODEL)
            rate = max(.5, min(2.0, speed * RATES[part["emotion"]]))
            voice_files = [MODEL_DIR / "voices" / (v + ".pt") for v in part_voice.split(",")]
            resolved = ",".join(str(p) for p in voice_files) if all(p.is_file() for p in voice_files) else part_voice
            for _, _, audio in PIPELINES[part_code](part["text"], voice=resolved, speed=rate):
                if audio is not None:
                    if hasattr(audio, "detach"):
                        audio = audio.detach().cpu().numpy()
                    chunks.append(np.asarray(audio, dtype=np.float32))
            if len(parts) > 1:
                chunks.append(np.zeros(2400, dtype=np.float32))
        if not chunks:
            raise ValueError("No audio was generated.")
        out = io.BytesIO()
        samples = np.clip(np.concatenate(chunks) * volume, -1, 1)
        sf.write(out, samples, 24000, format="WAV", subtype="PCM_16")
        return out.getvalue()


class Handler(BaseHTTPRequestHandler):
    def send_data(self, status, content_type, data):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    def send_json(self, status, data):
        self.send_data(status, "application/json", json.dumps(data).encode())

    def allowed(self):
        host = self.headers.get("Host", "")
        return (host in {f"localhost:{PORT}", f"127.0.0.1:{PORT}"}
                and self.headers.get("Origin", f"http://{host}") == f"http://{host}"
                and self.headers.get("Sec-Fetch-Site") != "cross-site")

    def do_GET(self):
        if not self.allowed():
            self.send_json(403, {"error": "Local access only"})
            return
        route = urlsplit(self.path).path
        if route == "/api/tts/config":
            self.send_json(200, {"languages": list(GROUPS), "voices": [
                {"id": v, "name": v, "language": lang} for v, (lang, _) in VOICE_MAP.items()
            ]})
        elif route in FILES:
            file = WEB / FILES[route]
            self.send_data(200, MIME[file.suffix], file.read_bytes())
        else:
            self.send_json(404, {"error": "Not found"})

    def do_POST(self):
        if not self.allowed():
            self.send_json(403, {"error": "Local access only"})
            return
        if urlsplit(self.path).path != "/api/tts/generate":
            self.send_json(404, {"error": "Not found"})
            return
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 100000 or self.headers.get_content_type() != "application/json":
                raise ValueError("Invalid request size or type")
            data = json.loads(self.rfile.read(size))
            text, voice, language = data.get("text"), data.get("voiceId"), data.get("language")
            if not isinstance(text, str) or not 0 < len(text.strip()) <= 5000:
                raise ValueError("Enter 1–5000 characters")
            if resolve_voice(voice)[0] != language:
                raise ValueError("Invalid voice or language")
            segments = data.get("segments")
            if segments is not None:
                if not isinstance(segments, list) or not 0 < len(segments) <= 200:
                    raise ValueError("Invalid emotion segments")
                for s in segments:
                    if not isinstance(s, dict):
                        raise ValueError("Invalid segment")
                    if s.get("type") == "pause":
                        if not isinstance(s.get("ms"), int) or not 0 <= s["ms"] <= 5000:
                            raise ValueError("Invalid pause")
                    elif (not isinstance(s.get("text"), str) or not s["text"].strip()
                          or s.get("emotion") not in RATES):
                        raise ValueError("Invalid speech segment")
                    elif s.get("voice"):
                        resolve_voice(s["voice"])
                if sum(len(s.get("text", "")) for s in segments) > 5000:
                    raise ValueError("Script is too long")
                if sum(s.get("ms", 0) for s in segments if s.get("type") == "pause") > 30000:
                    raise ValueError("Total pauses exceed 30 seconds")
            speed, volume = float(data.get("speed", 1)), float(data.get("volume", 1))
            if not .65 <= speed <= 1.5 or not 0 <= volume <= 1:
                raise ValueError("Invalid speed or volume")
            audio = generate(text.strip(), voice, segments, speed, volume)
            self.send_data(200, "audio/wav", audio)
        except (ValueError, TypeError, KeyError) as exc:
            self.send_json(400, {"error": str(exc)})
        except ImportError:
            self.send_json(503, {"error": "Install Kokoro dependencies in the project virtual environment."})
        except Exception as exc:
            print("Local synthesis failed:", repr(exc), flush=True)
            self.send_json(500, {"error": "Local synthesis failed. Check the server terminal and setup guide."})


if __name__ == "__main__":
    print(f"Soundscape Lab: http://localhost:{PORT} (local Kokoro)", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
