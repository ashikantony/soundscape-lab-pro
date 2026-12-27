CREATE TABLE pack_files (
  object_key TEXT PRIMARY KEY,
  chunk_count INTEGER NOT NULL,
  byte_size INTEGER NOT NULL,
  sha256 TEXT NOT NULL
);
CREATE TABLE pack_chunks (
  object_key TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY(object_key, chunk_index)
);
