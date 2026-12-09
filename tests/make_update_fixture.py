"""Generate an ephemeral trust anchor and signed x64-shaped payload for the offline publish test."""
import base64
import hashlib
import json
from pathlib import Path
import struct
import sys
from zipfile import ZipFile

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

source, assets = (Path(arg) for arg in sys.argv[1:3])
version = sys.argv[3]
name = f"VEXSSH-{version}-Windows-x64"
key = Ed25519PrivateKey.generate()
public = base64.b64encode(key.public_key().public_bytes_raw()).decode()
(source / "src-tauri/src").mkdir(parents=True, exist_ok=True)
(source / "src-tauri/src/updates.rs").write_text(f'const PUBLIC_KEY: &str = "{public}";', encoding="utf-8")
(source / "package.json").write_text(json.dumps({"version": version}), encoding="utf-8")
exe = bytearray(256)
exe[:2] = b"MZ"
struct.pack_into("<I", exe, 0x3c, 64)
struct.pack_into("<4sH", exe, 64, b"PE\0\0", 0x8664)
struct.pack_into("<H", exe, 64 + 24, 0x20B)
(assets / f"{name}-Portable.exe").write_bytes(exe)
raw = json.dumps({"schema": 1, "product": "com.vexssh.desktop", "version": version,
                  "target": "x86_64-pc-windows-msvc", "file": "VEXSSH.exe",
                  "size": len(exe), "sha256": hashlib.sha256(exe).hexdigest()}).encode()
with ZipFile(assets / f"{name}-Update.zip", "w") as archive:
    archive.writestr("manifest.json", raw)
    archive.writestr("manifest.sig", key.sign(raw))
    archive.writestr("VEXSSH.exe", exe)
