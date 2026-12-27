"""Package the static installable web app."""
from pathlib import Path
import zipfile

root = Path(__file__).resolve().parents[1]
assets = ["index.html", "style.css", "theme.css", "app.js", "voice.js", "audio-tools.js",
          "shell.js", "sw.js", "manifest.webmanifest", "icon.svg", "hero-art.svg",
          "icon-192.png", "icon-512.png", "studio-dsp.js", "commerce.js", "login.html",
          "preview-ui.wav", "preview-sweep.wav", "preview-impact.wav", "privacy.html", "terms.html"]
with zipfile.ZipFile(root / "SoundscapeLab-Studio-Web.zip", "w", zipfile.ZIP_DEFLATED) as archive:
    for name in assets:
        archive.write(root / "web" / name, name)
