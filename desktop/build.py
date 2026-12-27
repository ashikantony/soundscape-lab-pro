"""Build a Windows portable folder from the prepared Python environment."""
import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HERE = ROOT / "desktop"
ASSETS = ["index.html", "style.css", "app.js", "voice.js", "audio-tools.js",
          "theme.css", "shell.js", "icon.svg", "hero-art.svg", "manifest.webmanifest",
          "sw.js", "icon-192.png", "icon-512.png", "studio-dsp.js", "commerce.js", "login.html",
          "preview-ui.wav", "preview-sweep.wav", "preview-impact.wav", "privacy.html", "terms.html",
          "local-voice-server.py", "LICENSE", "THIRD-PARTY-NOTICES.md"]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=ROOT / "dist" / "SoundscapeLab")
    parser.add_argument("--reuse-runtime", type=Path, help="Copy an existing portable runtime using hard links when possible")
    args = parser.parse_args()
    out = args.output.resolve()
    if sys.platform != "win32":
        raise SystemExit("Build on 64-bit Windows with Python 3.11.")
    if out.exists():
        raise SystemExit(f"Output already exists: {out}. Choose a new --output directory.")
    import webview  # Verify desktop dependency is installed.
    model = HERE / "models" / "Kokoro-82M"
    if not (model / "kokoro-v1_0.pth").is_file() or not (model / "voices").is_dir():
        raise SystemExit("Download model files with desktop/fetch-model.py first.")
    compiler = Path(r"C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe")
    if not compiler.is_file():
        raise SystemExit("The .NET Framework C# compiler is required.")
    out.mkdir(parents=True)
    ignore = shutil.ignore_patterns("__pycache__", "*.pyc", ".cache", ".git")
    base = Path(sys.base_prefix).resolve()
    if args.reuse_runtime:
        def link_or_copy(source, destination):
            try:
                os.link(source, destination)
                return destination
            except OSError:
                return shutil.copy2(source, destination)
        shutil.copytree(args.reuse_runtime, out / "runtime", ignore=ignore, copy_function=link_or_copy)
    else:
        shutil.copytree(base, out / "runtime", ignore=shutil.ignore_patterns(
            "__pycache__", "*.pyc", "site-packages", ".cache"))
        site = Path(sys.prefix) / "Lib" / "site-packages"
        shutil.copytree(site, out / "runtime" / "Lib" / "site-packages", ignore=ignore)
    shutil.copytree(model, out / "models" / "Kokoro-82M", ignore=ignore)
    for name in ASSETS:
        source = (ROOT / "web" / name)
        if name == "local-voice-server.py":
            source = ROOT / "backend" / name
        elif name == "LICENSE":
            source = ROOT / name
        elif name == "THIRD-PARTY-NOTICES.md":
            source = ROOT / "docs" / name
        shutil.copy2(source, out / name)
    shutil.copy2(HERE / "desktop.py", out / "desktop.py")
    shutil.copy2(HERE / "PORTABLE-README.txt", out / "README.txt")
    subprocess.run([str(compiler), "/nologo", "/target:winexe", "/platform:x64",
                    "/reference:System.Windows.Forms.dll",
                    "/win32icon:" + str(HERE / "AppIcon.ico"),
                    "/out:" + str(out / "SoundscapeLab.exe"), str(HERE / "Launcher.cs")], check=True)
    print(f"Portable app created at {out}")


if __name__ == "__main__":
    main()
