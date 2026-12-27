"""Update web assets in the verified Windows bundle without recompressing its runtime."""
import copy
from pathlib import Path
import shutil
import zipfile

root=Path(__file__).resolve().parents[1]
old=root/"SoundscapeLab-Studio-Windows.zip"
new=root/"SoundscapeLab-Pro-Windows.zip"
prefix="SoundscapeLab-Studio/"
assets=["index.html","style.css","theme.css","app.js","voice.js","audio-tools.js",
        "studio-dsp.js","shell.js","sw.js","manifest.webmanifest","icon.svg",
        "hero-art.svg","icon-192.png","icon-512.png","commerce.js","login.html",
        "preview-ui.wav","preview-sweep.wav","preview-impact.wav","privacy.html","terms.html","local-voice-server.py"]
def asset_source(name):
    return root / ("backend" if name == "local-voice-server.py" else "web") / name

replacements={prefix+name for name in assets}
replacements.add(prefix+"SoundscapeLab.exe")
temporary=new.with_suffix(".tmp")
with zipfile.ZipFile(old) as src, old.open("rb") as raw, zipfile.ZipFile(temporary,"x",zipfile.ZIP_DEFLATED,compresslevel=1) as dst:
    entries=sorted(src.infolist(),key=lambda i:i.header_offset)
    for index,info in enumerate(entries):
        if info.filename in replacements:continue
        end=entries[index+1].header_offset if index+1<len(entries) else src.start_dir
        raw.seek(info.header_offset)
        item=copy.copy(info);item.header_offset=dst.fp.tell()
        remaining=end-info.header_offset
        while remaining:
            block=raw.read(min(1024*1024,remaining))
            if not block:raise IOError("Unexpected end of archive")
            dst.fp.write(block);remaining-=len(block)
        dst.filelist.append(item);dst.NameToInfo[item.filename]=item
    dst.start_dir=dst.fp.tell()
    for name in assets:dst.write(asset_source(name),prefix+name)
    dst.write(root/"dist/SoundscapeLab-Studio/SoundscapeLab.exe",prefix+"SoundscapeLab.exe")
temporary.replace(new)
print("Created",new)
for name in assets:
    shutil.copy2(asset_source(name),root/"dist/SoundscapeLab-Studio"/name)
