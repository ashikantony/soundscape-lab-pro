"""Create a source archive without runtimes, models or dependency caches."""
from pathlib import Path
import zipfile

root = Path(__file__).resolve().parents[1]
files = ["README.md", "LICENSE", ".gitignore"]
excluded = {"node_modules", ".wrangler", "www", "__pycache__", "models", ".gradle", "build",
            "Pods", "symlinks", "public", "DerivedData", ".git"}
for folder in ("web", "backend", "commerce", "tools", "desktop", "mobile", "tests", ".github",
               "store-listing", "docs", "downloads"):
    for path in (root / folder).rglob("*"):
        rel = path.relative_to(root)
        generated_host_web = rel.parts[:3] == ("desktop", "portable", "web")
        if path.is_file() and not excluded.intersection(rel.parts) and not generated_host_web:
            if path.name not in ("local.properties", "wrangler.local.jsonc") and not path.name.startswith(".dev.vars") and path.suffix != ".pyc":
                files.append(str(rel))
with zipfile.ZipFile(root / "SoundscapeLab-Studio-Source.zip", "w",
                     zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
    for name in sorted(set(files)):
        archive.write(root / name, name)
print(f"Archived {len(set(files))} source files.")
