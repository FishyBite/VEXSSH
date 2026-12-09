"""Publish a small read-only mirror of GitHub's designated latest stable release."""
import json
import os
import re
from pathlib import Path
from urllib.request import Request, urlopen

from build_download_index import REPO, change_notes


def release_manifest(release):
    tag = release.get("tag_name")
    if (not isinstance(tag, str) or not re.fullmatch(r"v(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}", tag)
            or release.get("draft") is not False or release.get("prerelease") is not False):
        raise ValueError("GitHub's latest release must be a published stable version")
    return {"tag_name": tag, "draft": False, "prerelease": False, "body": change_notes(release.get("body"))}


def refresh_manifest(output):
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "VEXSSH-release-manifest"}
    if token := os.environ.get("GITHUB_TOKEN"):
        headers["Authorization"] = f"Bearer {token}"
    request = Request(f"https://api.github.com/repos/{REPO}/releases/latest", headers=headers)
    with urlopen(request, timeout=30) as response:
        manifest = release_manifest(json.load(response))
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    refresh_manifest(Path(__file__).resolve().parents[1] / "release" / "latest.json")
