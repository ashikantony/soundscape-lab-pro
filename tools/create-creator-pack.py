"""Render the original Soundscape Creator Pack and small public previews."""
from pathlib import Path
import array
import json
import math
import random
import sys
import wave
import zipfile

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "dist" / "creator-pack"
RATE = 44100
FAMILIES = ("ui", "sweep", "impact", "texture", "transition", "room")
TAU = 2 * math.pi


def render(family, variant, duration):
    rng = random.Random(f"soundscape-original-{family}-{variant}")
    low = 0.0
    phase = 0.0
    samples = []
    for i in range(round(RATE * duration)):
        t = i / RATE
        x = t / duration
        noise = rng.uniform(-1, 1)
        low += (noise - low) * (0.015 + variant * 0.008)
        if family == "ui":
            freq = (480 + 95 * variant) * (1 + (0.65 if variant % 2 else -0.3) * math.exp(-t * 28))
            env = min(1, t * 900) * math.exp(-x * 6)
            value = (math.sin(phase) + .22 * math.sin(phase * 2.01)) * env
        elif family == "sweep":
            freq = (130 + 45 * variant) * (1 + 4 * x * x)
            env = math.sin(math.pi * x) ** 1.4
            value = (.38 * math.sin(phase) + .45 * noise + 1.8 * low) * env
        elif family == "impact":
            freq = (45 + 12 * variant) * (1 + 2.8 * math.exp(-t * 35))
            env = min(1, t * 500) * math.exp(-x * 5)
            value = (.8 * math.sin(phase) + .6 * noise * math.exp(-t * 36)) * env
        elif family == "texture":
            freq = 75 + 17 * variant
            env = math.sin(math.pi * x) ** .7
            value = (2.8 * low + .16 * math.sin(phase + 3 * math.sin(t * (3 + variant)))) * env
        elif family == "transition":
            freq = (230 + variant * 65) * (1.7 - 1.2 * x)
            env = math.sin(math.pi * x) ** 1.2
            value = (.4 * math.sin(phase) + .25 * math.sin(phase * 1.5) + noise * .2) * env
        else:
            freq = 90 + variant * 21
            env = math.sin(math.pi * x) ** .6
            value = (2.4 * low + .08 * math.sin(phase) * math.sin(t * (2 + variant))) * env
        phase += TAU * freq / RATE
        samples.append(value)
    peak = max(abs(v) for v in samples) or 1
    gain = .82 / peak
    return array.array("h", (round(max(-1, min(1, v * gain)) * 32767) for v in samples))


def write_wav(path, samples):
    if sys.byteorder != "little":
        samples.byteswap()
    with wave.open(str(path), "wb") as out:
        out.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
        out.writeframes(samples.tobytes())


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    preview = ROOT / "web"
    manifest = []
    for family in FAMILIES:
        folder = OUT / family
        folder.mkdir(exist_ok=True)
        for variant in range(1, 5):
            duration = {"ui":.32,"sweep":1.8,"impact":.85,"texture":2.6,"transition":1.25,"room":3.0}[family] * (1 + .06 * variant)
            name = f"{family}-{variant:02}.wav"
            write_wav(folder / name, render(family, variant, duration))
            manifest.append({"file":f"{family}/{name}","seconds":round(duration,2)})
            if variant == 1 and family in ("ui","sweep","impact"):
                write_wav(preview / f"preview-{family}.wav", render(family, variant, duration))
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    (OUT / "LICENSE.txt").write_text(
        "Soundscape Creator Pack v1\nYou may use these WAV files in personal and commercial productions, "
        "including client work. Do not resell or redistribute the standalone sample files. "
        "No attribution is required. The generator source is separately MIT licensed.\n")
    (OUT / "README.txt").write_text(
        "Soundscape Creator Pack v1\n24 original synthesized mono WAV effects, 44.1 kHz / 16-bit.\n"
        "Import WAV files into Soundscape Lab or another audio editor. See LICENSE.txt.\n")
    archive = ROOT / "dist" / "creator-pack-v1.zip"
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as z:
        for path in sorted(OUT.rglob("*")):
            if path.is_file():
                z.write(path, path.relative_to(OUT))
    print(archive)


if __name__ == "__main__":
    main()
