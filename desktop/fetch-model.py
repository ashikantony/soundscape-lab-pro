"""Download the Apache-licensed Kokoro files for an offline desktop bundle."""
from pathlib import Path
from huggingface_hub import snapshot_download

target = Path(__file__).resolve().parent / "models" / "Kokoro-82M"
snapshot_download(
    repo_id="hexgrad/Kokoro-82M",
    local_dir=str(target),
    allow_patterns=["config.json", "kokoro-v1_0.pth", "voices/*.pt", "README.md", "VOICES.md"],
)
print("Model files downloaded to", target)
