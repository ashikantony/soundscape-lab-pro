"""Create a source archive without runtimes, models or dependency caches."""
from pathlib import Path
import zipfile

root = Path(__file__).resolve().parents[1]
files = ["index.html", "style.css", "theme.css", "app.js", "voice.js",
         "audio-tools.js", "shell.js", "sw.js", "manifest.webmanifest", "icon.svg",
         "hero-art.svg", "icon-192.png", "icon-512.png", "studio-dsp.js", "local-voice-server.py",
         "requirements-voice.txt", "README.md", "PLATFORMS.md", "LICENSE",
         "THIRD-PARTY-NOTICES.md", "BUSINESS-PLAN.md", ".gitignore", "build-pack.cjs"]
excluded = {"node_modules", "www", "web", "__pycache__", "models", ".gradle", "build",
            "Pods", "symlinks", "public", "DerivedData", ".git"}
for folder in ("desktop", "mobile", "tests", ".github", "store-listing", "docs"):
    for path in (root / folder).rglob("*"):
        rel = path.relative_to(root)
        if path.is_file() and not excluded.intersection(rel.parts) and path.suffix != ".pyc":
            if path.name != "local.properties":
                files.append(str(rel))
with zipfile.ZipFile(root / "SoundscapeLab-Studio-Source.zip", "w",
                     zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
    for name in sorted(set(files)):
        archive.write(root / name, name)
print(f"Archived {len(set(files))} source files.")
