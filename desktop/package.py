"""Archive an existing portable build without Python bytecode caches."""
import argparse
from pathlib import Path
import zipfile

parser = argparse.ArgumentParser()
parser.add_argument("--folder", type=Path, default=Path("dist/SoundscapeLab"))
parser.add_argument("--output", type=Path, default=Path("SoundscapeLab-Windows-portable.zip"))
args = parser.parse_args()
folder = args.folder.resolve()
if not (folder / "SoundscapeLab.exe").is_file():
    raise SystemExit("Portable build is missing.")
with zipfile.ZipFile(args.output, "x", zipfile.ZIP_DEFLATED, compresslevel=1, allowZip64=True) as archive:
    for path in folder.rglob("*"):
        if path.is_file() and "__pycache__" not in path.parts and path.suffix != ".pyc":
            archive.write(path, Path(folder.name) / path.relative_to(folder))
print("Archive created:", args.output)
