"""Build an inventory from a Windows Cargo metadata snapshot and installed npm packages."""

import argparse
import hashlib
import json
import re
from pathlib import Path


def load_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))

def notice_text(path):
    # Preserve line indentation and wording. Upstream archives sometimes pad
    # line endings, which do not carry a notice or copyright statement.
    return "\n".join(line.rstrip() for line in path.read_text(encoding="utf-8-sig").splitlines()).strip()


def texts_in(folder, declared_file=None):
    marker = re.compile(r"^(license|licence|copying|copyright|notice|unlicense|ofl)(?:[.\-_]|$)", re.I)
    files = [p for p in folder.iterdir() if p.is_file() and marker.match(p.name)]
    if declared_file:
        explicit = folder / declared_file
        if explicit.is_file() and explicit not in files:
            files.append(explicit)
    return [
        (file.name, notice_text(file))
        for file in sorted(files, key=lambda p: p.name.lower())
    ]

def native_notices(metadata):
    packages = {package["name"]: package for package in metadata["packages"]}
    vendor_paths = {
        "libssh2-sys": ["libssh2/COPYING"],
        "libz-sys": ["src/zlib/LICENSE", "src/zlib-ng/LICENSE.md"],
        "openssl-src": ["openssl/LICENSE.txt"],
    }
    for name, paths in vendor_paths.items():
        package = packages.get(name)
        if not package:
            continue
        for entry in paths:
            text = notice_text(Path(package["manifest_path"]).parent / entry)
            yield f"{name} {package['version']} {entry}", text


def reachable_runtime(resolve):
    """Use normal dependencies from `cargo metadata --filter-platform …`."""
    nodes = {item["id"]: item for item in resolve["nodes"]}
    visited = set()
    pending = [resolve["root"]]
    while pending:
        current = pending.pop()
        if current in visited:
            continue
        visited.add(current)
        pending.extend(
            dependency["pkg"]
            for dependency in nodes[current]["deps"]
            if any(kind["kind"] is None for kind in dependency["dep_kinds"])
        )
    return visited


def cargo_packages(metadata):
    runtime = reachable_runtime(metadata["resolve"])
    for package in metadata["packages"]:
        if package["id"] not in runtime or not package["source"]:
            continue
        folder = Path(package["manifest_path"]).parent
        yield (
            package["name"],
            package["version"],
            package.get("license") or "UNVERIFIED",
            texts_in(folder, package.get("license_file")),
            f"https://crates.io/crates/{package['name']}/{package['version']}",
        )


def npm_packages(repo, lock):
    for install_path, item in lock["packages"].items():
        if not install_path or item.get("dev"):
            continue
        folder = repo / install_path
        manifest_path = folder / "package.json"
        if not manifest_path.is_file():
            if item.get("optional"):
                continue
            raise SystemExit(f"Missing package from npm ci: {install_path}")
        manifest = load_json(manifest_path)
        version = manifest["version"]
        if version != item["version"]:
            raise SystemExit(f"Unexpected npm package version: {install_path}")
        name = manifest["name"]
        license_id = manifest.get("license") or "UNVERIFIED"
        if not isinstance(license_id, str):
            raise SystemExit(f"License must be reviewed for {name}@{version}")
        notices = texts_in(folder)
        if name == "@novnc/novnc":
            notices.extend((f"docs/{file.name}", notice_text(file))
                           for file in sorted((folder / "docs").glob("LICENSE*")))
            notices.append(("AUTHORS", notice_text(folder / "AUTHORS")))
        yield name, version, license_id, notices, f"https://www.npmjs.com/package/{name}/v/{version}"


def build_report(repo, metadata_path, lock_path, supplemental):
    metadata = load_json(metadata_path)
    rust = sorted(cargo_packages(metadata), key=lambda item: item[:2])
    npm = sorted(npm_packages(repo, load_json(lock_path)), key=lambda item: item[:2])
    sections = [
        "# VEXSSH third-party licenses\n",
        "The [MIT license](LICENSE) covers VEXSSH project code. Third-party components retain their own licenses.\n",
        "## Bundled fonts\n",
        "- [Inter](public/licenses/Inter.txt), SIL Open Font License 1.1",
        "- [IBM Plex Mono](public/licenses/IBM-Plex-Mono.txt), SIL Open Font License 1.1",
        "- [JetBrains Mono](public/licenses/JetBrains-Mono.txt), SIL Open Font License 1.1\n",
        "## Database bridge\n",
        "The Go database bridge ships with its [copyright and license notices](tools/dbbridge/THIRD-PARTY-NOTICES.txt).\n",
        "## Vendored native code\n",
        "The notice bundle includes the OpenSSL, libssh2 and zlib source notices. The [SQLite core is public domain](https://www.sqlite.org/copyright.html). WebView2 is a separately distributed Microsoft runtime and is covered by its own terms.\n",
        "## Dependency inventories\n",
        "The Rust inventory follows normal Cargo dependencies on x64 Windows. The npm inventory uses installed production dependencies from the package lock and can include packages that Vite does not bundle. Dual-license expressions reproduce each dependency's declared terms. The [notice bundle](THIRD_PARTY_NOTICES.txt) carries the corresponding license texts and copyright notices. For MPL-covered dependencies, the inventory links to the published source packages.\n",
        "Run `npm ci` from the repository root. Use an x64 Windows Rust toolchain and Python 3.10 or later to regenerate the inventories. The generator reads the local package archives and supplemental notice files.\n",
        "```powershell",
        "$licenseMetadata=Join-Path $env:TEMP 'vexssh-license-metadata.json'",
        "cargo fetch --locked --target x86_64-pc-windows-msvc --manifest-path src-tauri/Cargo.toml",
        "cargo metadata --locked --offline --format-version 1 --filter-platform x86_64-pc-windows-msvc --manifest-path src-tauri/Cargo.toml | Set-Content -Encoding utf8 $licenseMetadata",
        "python tools/build_license_inventory.py --repo . --cargo-metadata $licenseMetadata --lock package-lock.json --supplemental tools/license-notices/sources.json --output THIRD_PARTY_LICENSES.md --notices THIRD_PARTY_NOTICES.txt --fail-missing",
        "```\n",
    ]
    notices = {}
    missing = []
    for title, group, ecosystem in [("Rust", rust, "cargo"), ("JavaScript", npm, "npm")]:
        sections.extend([f"### {title}\n", "| Package | Version | Declared license | License and notices |",
                         "|---|---|---|---|"])
        for name, version, spdx, files, package_url in group:
            refs = []
            for filename, notice in files:
                if not notice:
                    continue
                hash_prefix = notice_id(notice, notices, f"{name} {version} {filename}")
                refs.append(f"`{hash_prefix}`")
            for url, file in supplemental.get(f"{ecosystem}:{name}@{version}", []):
                text = notice_text(repo / file)
                hash_prefix = notice_id(text, notices, f"{name} {version} {Path(file).name}")
                refs.append(f"`{hash_prefix}` · [upstream]({url})")
            if not refs:
                missing.append(f"{ecosystem}:{name}@{version}")
                refs.append("UNVERIFIED · see published package")
            sections.append(f"| [{name}]({package_url}) | {version} | {spdx} | {', '.join(refs)} |")
        sections.append("")
    notice_lines = ["VEXSSH third-party copyright and license notices", "",
                    "THIRD_PARTY_LICENSES.md maps dependencies to the notice IDs below.",
                    "Identical notice texts appear once.", ""]
    for digest, (description, text) in notices.items():
        notice_lines.extend([f"{digest}  {description}", "=" * 68, text, ""])
    notice_lines.extend(["Vendored native code", "=" * 68])
    for description, text in native_notices(metadata):
        notice_lines.extend([description, text, ""])
    notice_lines.extend(["Bundled fonts", "=" * 68])
    for name in ("Inter.txt", "IBM-Plex-Mono.txt", "JetBrains-Mono.txt"):
        notice_lines.extend([name, notice_text(repo / "public" / "licenses" / name), ""])
    notice_lines.extend(["Go database bridge", "=" * 68,
                         notice_text(repo / "tools" / "dbbridge" / "THIRD-PARTY-NOTICES.txt"), ""])
    print(f"{len(rust)} Cargo packages, {len(npm)} npm packages, {len(notices)} distinct texts")
    if missing:
        print("UNVERIFIED archive omissions: " + ", ".join(missing))
    return "\n".join(sections), "\n".join(notice_lines), missing


def notice_id(text, notices, description):
    digest = hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]
    notices.setdefault(digest, (description, text))
    return digest


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, required=True)
    parser.add_argument("--cargo-metadata", type=Path, required=True)
    parser.add_argument("--lock", type=Path, required=True)
    parser.add_argument("--supplemental", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--notices", type=Path, required=True)
    parser.add_argument("--fail-missing", action="store_true")
    arguments = parser.parse_args()
    extras = load_json(arguments.supplemental) if arguments.supplemental else {}
    output, notices, missing = build_report(arguments.repo, arguments.cargo_metadata, arguments.lock, extras)
    if arguments.fail_missing and missing:
        raise SystemExit("Complete the listed third-party notice sources before release.")
    arguments.output.write_text(output, encoding="utf-8", newline="\n")
    arguments.notices.write_text(notices, encoding="utf-8", newline="\n")
