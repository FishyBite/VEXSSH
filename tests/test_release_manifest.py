"""The public update fallback follows GitHub's designated stable release."""
import io
import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from build_release_manifest import refresh_manifest, release_manifest
from release_navigation_block import END, START


class ReleaseManifestTests(unittest.TestCase):
    def test_exact_latest_endpoint_and_change_notes_only(self):
        body = f"{START}\nVersion navigation\n{END}\n\n## What's changed\n\n- Fix × button.\n\n## Windows x64 downloads\nURLs"
        response = {"tag_name": "v1.3.1", "draft": False, "prerelease": False, "body": body, "assets": [1]}
        with TemporaryDirectory() as root, patch("build_release_manifest.urlopen") as get:
            get.return_value = io.BytesIO(json.dumps(response).encode())
            output = Path(root) / "release/latest.json"
            refresh_manifest(output)
            self.assertEqual(get.call_count, 1)
            self.assertEqual(get.call_args.args[0].full_url, "https://api.github.com/repos/FishyBite/VEXSSH/releases/latest")
            self.assertEqual(json.loads(output.read_text(encoding="utf-8")), {
                "tag_name": "v1.3.1", "draft": False, "prerelease": False, "body": "- Fix × button.",
            })

    def test_rejects_drafts_candidates_and_missing_flags(self):
        for tag, draft, prerelease in [
            ("v1.3.2", True, False), ("v1.3.2", False, True), ("v1.3.2-rc.1", False, False),
            ("v1.3.02", False, False), ("main", False, False), ("v1.3.2", None, False),
        ]:
            with self.subTest(tag=tag, draft=draft, prerelease=prerelease), self.assertRaises(ValueError):
                release_manifest({"tag_name": tag, "draft": draft, "prerelease": prerelease})

    def test_api_failure_does_not_replace_previous_manifest(self):
        error = HTTPError("https://api.github.com/", 403, "rate limit", {}, None)
        with TemporaryDirectory() as root, patch("build_release_manifest.urlopen", side_effect=error):
            output = Path(root) / "latest.json"
            output.write_bytes(b"previous manifest")
            with self.assertRaises(HTTPError):
                refresh_manifest(output)
            self.assertEqual(output.read_bytes(), b"previous manifest")


if __name__ == "__main__":
    unittest.main()
