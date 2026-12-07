import io
import os
import stat
import sys
import tarfile
import tempfile
import unittest
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src-tauri" / "src"))
from remote_archive import extract, name_parts, run


class ArchiveTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.folder = Path(temporary.name)

    def check_zip(self, names):
        data = io.BytesIO()
        with zipfile.ZipFile(data, "w") as writer:
            for name, content in names:
                writer.writestr(name, content)
        with zipfile.ZipFile(data) as reader:
            extract(reader, self.folder)

    def test_portable_names_and_empty_directory(self):
        self.check_zip([("folder/", b""), ("folder/semi; 'quoted'", "hello")])
        self.assertEqual((self.folder / "folder" / "semi; 'quoted'").read_text(), "hello")

    def test_invalid_path_and_special_file_abort(self):
        with self.assertRaises(ValueError):
            name_parts("a\\b")
        for name in ("../escape", "folder/../escape", "/etc/issue", "C:/temp/name"):
            with self.subTest(name=name), self.assertRaises(ValueError):
                self.check_zip([(name, b"data")])
        link = zipfile.ZipInfo("link")
        link.create_system = 3
        link.external_attr = (stat.S_IFLNK | 0o777) << 16
        with self.assertRaisesRegex(ValueError, "link or special"):
            self.check_zip([(link, b"somewhere")])

    def test_preexisting_files_are_not_replaced(self):
        (self.folder / "report").write_bytes(b"original")
        with self.assertRaises(FileExistsError):
            self.check_zip([("report", b"new")])
        self.assertEqual((self.folder / "report").read_bytes(), b"original")

    def test_tar_stream_preserves_files_and_rejects_links(self):
        data = io.BytesIO()
        with tarfile.open(fileobj=data, mode="w:gz") as writer:
            member = tarfile.TarInfo("./a/b")
            member.size = 4
            writer.addfile(member, io.BytesIO(b"good"))
            link = tarfile.TarInfo("bad")
            link.type = tarfile.SYMTYPE
            link.linkname = "../outside"
            writer.addfile(link)
        data.seek(0)
        with tarfile.open(fileobj=data, mode="r|gz") as reader, self.assertRaisesRegex(ValueError, "link"):
            extract(reader, self.folder)
        self.assertEqual((self.folder / "a" / "b").read_bytes(), b"good")
        self.assertFalse((self.folder / "bad").exists())

    @unittest.skipUnless(os.name == "posix", "Exercises the remote POSIX filesystem")
    def test_roundtrip_both_formats_and_atomic_no_overwrite(self):
        src = self.folder / "source's; dir"
        src.mkdir()
        (src / "empty").mkdir()
        (src / "data").write_bytes(bytes(range(255)))
        for fmt in ("tar.gz", "zip"):
            job = {"folder": str(self.folder), "entries": [src.name], "output": "data." + fmt, "mode": fmt}
            run(job)
            before = (self.folder / job["output"]).read_bytes()
            with self.assertRaises(FileExistsError):
                run(job)
            self.assertEqual((self.folder / job["output"]).read_bytes(), before)
            run(dict(job, entries=[job["output"]], output="out-" + fmt, mode="extract"))
            result = self.folder / ("out-" + fmt) / src.name
            self.assertTrue((result / "empty").is_dir())
            self.assertEqual((result / "data").read_bytes(), (src / "data").read_bytes())

    @unittest.skipUnless(os.name == "posix", "Exercises the remote POSIX filesystem")
    def test_failed_operations_clean_staging(self):
        with zipfile.ZipFile(self.folder / "bad.zip", "w") as writer:
            writer.writestr("first", "ok")
            writer.writestr("../bad", "outside")
        with self.assertRaises(ValueError):
            run({"folder": str(self.folder), "entries": ["bad.zip"], "output": "extracted", "mode": "extract"})
        self.assertFalse((self.folder / "extracted").exists())
        (self.folder / "link").symlink_to(self.folder / "bad.zip")
        with self.assertRaises(ValueError):
            run({"folder": str(self.folder), "entries": ["link"], "output": "new.tar.gz", "mode": "tar.gz"})
        self.assertCountEqual(os.listdir(self.folder), ["bad.zip", "link"])


if __name__ == "__main__":
    unittest.main()
