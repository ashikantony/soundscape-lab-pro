"""Convert a generated ZIP to a private D1 import file (never commit the output)."""
from pathlib import Path
import hashlib

root = Path(__file__).resolve().parents[1]
source = root / "dist" / "creator-pack-v1.zip"
data = source.read_bytes()
size = 32768
chunks = [data[i:i + size] for i in range(0, len(data), size)]
key = "creator-pack-v1.zip"
lines = [
    f"INSERT OR REPLACE INTO pack_chunks(object_key,chunk_index,data) VALUES('{key}',{i},X'{chunk.hex()}');"
    for i, chunk in enumerate(chunks)
]
lines.append(f"INSERT OR REPLACE INTO pack_files VALUES('{key}',{len(chunks)},{len(data)},'{hashlib.sha256(data).hexdigest()}');")
target = root / "dist" / "creator-pack-import.sql"
target.write_text("\n".join(lines) + "\n", encoding="ascii")
print(target)
