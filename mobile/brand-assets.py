"""Refresh native icons and splash artwork. Requires Pillow."""
from pathlib import Path
from PIL import Image

here = Path(__file__).resolve().parent
icon = Image.open(here.parent / "web" / "icon-512.png").convert("RGBA")
res = here / "android/app/src/main/res"
ios = here / "ios/App/App/Assets.xcassets"


def artwork(size, fraction):
    canvas = Image.new("RGB", size, "#182b4b")
    side = int(min(size) * fraction)
    mark = icon.resize((side, side), Image.Resampling.LANCZOS)
    canvas.paste(mark, ((size[0]-side)//2, (size[1]-side)//2), mark)
    return canvas


artwork((1024, 1024), .78).save(ios / "AppIcon.appiconset/AppIcon-512@2x.png")
for file in (ios / "Splash.imageset").glob("*.png"):
    with Image.open(file) as old:
        size = old.size
    artwork(size, .28).save(file)
for folder in res.glob("mipmap-*"):
    for file in folder.glob("*.png"):
        with Image.open(file) as old:
            size = old.size
        if "foreground" in file.name:
            image = Image.new("RGBA", size, (0, 0, 0, 0))
            side = int(min(size)*.62)
            mark = icon.resize((side, side), Image.Resampling.LANCZOS)
            image.paste(mark, ((size[0]-side)//2, (size[1]-side)//2), mark)
        else:
            image = artwork(size, .9)
        image.save(file)
for file in res.glob("drawable*/splash.png"):
    with Image.open(file) as old:
        size = old.size
    artwork(size, .28).save(file)
