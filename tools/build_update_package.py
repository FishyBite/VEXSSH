"""Build a signed, stored ZIP for the VEXSSH local updater."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import struct
import subprocess
import tempfile
from zipfile import ZipFile, ZIP_STORED

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey


def trusted_key(source):
    backend = (source / "src-tauri" / "src" / "updates.rs").read_text(encoding="utf-8")
    match = re.search(r'const PUBLIC_KEY: &str = "([A-Za-z0-9+/=]+)";', backend)
    if not match:
        raise ValueError("Missing trusted updater public key")
    return base64.b64decode(match.group(1), validate=True)


def verify_package(path, binary, version, public):
    """Check the archive against both the app's trust anchor and the released portable."""
    size = binary.stat().st_size
    if not 256 <= size <= 256 * 1024 * 1024 or path.stat().st_size > size + 65536:
        raise ValueError("Invalid update archive or executable size")
    with ZipFile(path) as package, binary.open("rb") as portable:
        if portable.read(2) != b"MZ":
            raise ValueError("Invalid Windows executable")
        portable.seek(0x3c)
        pe = int.from_bytes(portable.read(4), "little")
        if not 64 <= pe <= min(1024 * 1024, size - 26):
            raise ValueError("Invalid PE header offset")
        portable.seek(pe)
        header = portable.read(26)
        if (header[:4] != b"PE\0\0" or struct.unpack_from("<H", header, 4)[0] != 0x8664
                or struct.unpack_from("<H", header, 24)[0] != 0x20B):
            raise ValueError("Expected a 64-bit Windows executable")
        portable.seek(0)
        entries = package.infolist()
        limits = {"manifest.json": 4096, "manifest.sig": 64, "VEXSSH.exe": size}
        if len(entries) != len(limits) or set(package.namelist()) != set(limits):
            raise ValueError("Unexpected update archive entries")
        for item in entries:
            if (item.compress_type != ZIP_STORED or item.flag_bits & 1 or
                    item.external_attr >> 28 == 0xA or item.file_size > limits[item.filename]):
                raise ValueError("Unsupported update archive entry")
        raw = package.read("manifest.json")
        Ed25519PublicKey.from_public_bytes(public).verify(package.read("manifest.sig"), raw)
        if package.getinfo("VEXSSH.exe").file_size != size:
            raise ValueError("Update executable size differs from the portable")
        digest = hashlib.file_digest(portable, "sha256").hexdigest()
        expected = {"schema": 1, "product": "com.vexssh.desktop", "version": version,
                    "target": "x86_64-pc-windows-msvc", "file": "VEXSSH.exe",
                    "size": size, "sha256": digest}
        manifest = json.loads(raw)
        if (manifest != expected or type(manifest["schema"]) is not int
                or type(manifest["size"]) is not int):
            raise ValueError("Signed update manifest does not match this release")
        with package.open("VEXSSH.exe") as embedded:
            if hashlib.file_digest(embedded, "sha256").hexdigest() != digest:
                raise ValueError("Signed update ZIP does not contain the released portable")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--binary", required=True, type=Path)
    parser.add_argument("--private-key", type=Path, help="Raw Ed25519 key file for local signing")
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--verify-only", action="store_true")
    parser.add_argument("--tag", help="Require the checkout version to match this release tag")
    args = parser.parse_args()
    source = Path(__file__).resolve().parents[1]
    version = json.loads((source / "package.json").read_text(encoding="utf-8"))["version"]
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError("Only stable release versions can be packaged")
    if args.tag is not None and args.tag != f"v{version}":
        raise ValueError("Update version does not match the release tag")
    binary = args.binary.resolve(strict=True)
    public = trusted_key(source)
    if args.verify_only:
        verify_package(args.output, binary, version, public)
        print(f"Verified signed VEXSSH {version} update")
        return
    encoded_key = os.environ.pop("VEXSSH_UPDATE_SIGNING_KEY_B64", None)
    if (args.private_key is None) == (not encoded_key):
        raise ValueError("Provide exactly one release signing key source")
    if os.name != "nt":
        raise RuntimeError("Create this Windows release package on Windows to verify its resource version")
    result = subprocess.run(
        ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
         "(Get-Item -LiteralPath $env:VEXSSH_UPDATE_BINARY).VersionInfo.ProductVersion"],
        env={**os.environ, "VEXSSH_UPDATE_BINARY": str(binary)},
        text=True, capture_output=True, check=True, creationflags=subprocess.CREATE_NO_WINDOW,
    )
    if result.stdout.strip() != version:
        raise ValueError("Executable resource version does not match the source release")
    executable = binary.read_bytes()
    if not 256 <= len(executable) <= 256 * 1024 * 1024 or executable[:2] != b"MZ":
        raise ValueError("Invalid release executable")
    seed = args.private_key.read_bytes() if args.private_key else base64.b64decode(encoded_key, validate=True)
    key = Ed25519PrivateKey.from_private_bytes(seed)
    if public != key.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw):
        raise ValueError("Signing key does not match the application's trusted release key")
    manifest = json.dumps({
        "schema": 1, "product": "com.vexssh.desktop", "version": version,
        "target": "x86_64-pc-windows-msvc", "file": "VEXSSH.exe",
        "size": len(executable), "sha256": hashlib.sha256(executable).hexdigest(),
    }, sort_keys=True, separators=(",", ":")).encode("utf-8")
    signature = key.sign(manifest)
    output = args.output.resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(prefix="vexssh-release-", suffix=".tmp", dir=output.parent, delete=False) as temporary:
        staged = Path(temporary.name)
    try:
        with ZipFile(staged, "w", compression=ZIP_STORED, allowZip64=False) as package:
            package.writestr("manifest.json", manifest)
            package.writestr("manifest.sig", signature)
            package.writestr("VEXSSH.exe", executable)
        verify_package(staged, binary, version, public)
        os.replace(staged, output)
    finally:
        staged.unlink(missing_ok=True)
    print(f"Signed VEXSSH {version} update package: {output.name} ({output.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
