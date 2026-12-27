"""Cross-compile browser-hosted macOS and Linux builds with Go installed."""
import os
from pathlib import Path
import plistlib
import shutil
import subprocess
import tarfile
import zipfile

root = Path(__file__).resolve().parents[1]
source = root / "desktop/portable"
web = source / "web"
web.mkdir(exist_ok=True)
assets = ["index.html","style.css","theme.css","app.js","voice.js","audio-tools.js",
          "studio-dsp.js","shell.js","sw.js","manifest.webmanifest","icon.svg",
          "hero-art.svg","icon-192.png","icon-512.png","commerce.js","login.html",
          "preview-ui.wav","preview-sweep.wav","preview-impact.wav","privacy.html","terms.html"]
for name in assets:
    shutil.copy2(root / "web" / name, web / name)
out = root / "dist/portable-hosts"
out.mkdir(parents=True, exist_ok=True)
go = os.environ.get("GO_EXE", "go")
for system in ("darwin", "linux"):
    for arch in ("amd64", "arm64"):
        name = f"SoundscapeLab-{system}-{arch}"
        folder = out / name
        folder.mkdir(exist_ok=True)
        binary = (folder / "Soundscape Lab.app/Contents/MacOS/SoundscapeLab"
                  if system == "darwin" else folder / "SoundscapeLab")
        binary.parent.mkdir(parents=True, exist_ok=True)
        env = dict(os.environ, GOOS=system, GOARCH=arch, CGO_ENABLED="0", GO111MODULE="off")
        subprocess.run([go,"build","-trimpath","-ldflags=-s -w","-o",str(binary),"main.go"],
                       cwd=source,env=env,check=True)
        binary.chmod(0o755)
        shutil.copy2(root / "LICENSE",folder / "LICENSE")
        (folder / "README.txt").write_text(
            "Open Soundscape Lab.app on macOS or run ./SoundscapeLab on Linux.\n"
            "The host opens your browser and serves the embedded studio on loopback.\n"
            "Use Quit desktop host in the sidebar to stop it. Device voices depend on your browser.\n"
            "Kokoro requires the separate Python desktop setup in PLATFORMS.md.\n"
            "These builds are unsigned and have not been tested on target hardware.\n",
            encoding="utf-8")
        shutil.copy2(root / "docs" / "PLATFORMS.md",folder / "PLATFORMS.md")
        if system == "darwin":
            contents = folder / "Soundscape Lab.app/Contents"
            resources = contents / "Resources"
            resources.mkdir(exist_ok=True)
            shutil.copy2(source / "AppIcon.icns",resources / "AppIcon.icns")
            with (contents / "Info.plist").open("wb") as f:
                plistlib.dump({"CFBundleExecutable":"SoundscapeLab","CFBundleIdentifier":"org.soundscapelab.desktop",
                    "CFBundleName":"Soundscape Lab","CFBundleDisplayName":"Soundscape Lab",
                    "CFBundlePackageType":"APPL","CFBundleShortVersionString":"1.1.0",
                    "CFBundleVersion":"2","CFBundleIconFile":"AppIcon.icns","LSUIElement":True},f)
        with zipfile.ZipFile(out / (name+".zip"),"w",zipfile.ZIP_DEFLATED,compresslevel=6) as z:
            for file in folder.rglob("*"):
                if file.is_file():
                    info=zipfile.ZipInfo.from_file(file,str(Path(name)/file.relative_to(folder)).replace("\\","/"))
                    info.external_attr=((0o100755 if file==binary else 0o100644)<<16)
                    info.compress_type=zipfile.ZIP_DEFLATED
                    z.writestr(info,file.read_bytes())
        print("Built",name,flush=True)
