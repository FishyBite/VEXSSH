"""Run over a verified SSH channel with a base64-encoded JSON argument."""
import base64
import json
import os
import shutil
import stat
import sys
import tarfile
import tempfile
import threading
import zipfile
from contextlib import closing
from pathlib import Path

MAX_MEMBERS = 100_000
MAX_EXTRACTED = 16 * 1024**3


def name_parts(name):
    parts = name.rstrip("/").split("/")
    if any(part in ("", ".", "..") or "\\" in part or ":" in part
           or any(ord(char) < 32 for char in part) for part in parts):
        raise ValueError("Archive contains an unsafe name: %r" % name)
    if len(parts) > 100:
        raise ValueError("Archive directory nesting exceeds 100 levels.")
    return parts


def leaf(name):
    if len(name_parts(name)) != 1 or "/" in name:
        raise ValueError("Choose an item in the current folder.")
    return name


def pack(container, folder_fd, name, prefix, counter):
    parts = name_parts(prefix)
    mode = os.stat(name, dir_fd=folder_fd, follow_symlinks=False).st_mode
    if not (stat.S_ISDIR(mode) or stat.S_ISREG(mode)):
        raise ValueError("Symbolic links and special files cannot be compressed: %r" % prefix)
    flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
    fd = os.open(name, flags | (os.O_DIRECTORY if stat.S_ISDIR(mode) else 0), dir_fd=folder_fd)
    try:
        info = os.fstat(fd)
        directory = stat.S_ISDIR(info.st_mode)
        if not (directory or stat.S_ISREG(info.st_mode)):
            raise ValueError("File changed type: %r" % prefix)
        counter[0] += 1
        if counter[0] > MAX_MEMBERS:
            raise ValueError("Archive exceeds the file count limit.")
        if isinstance(container, tarfile.TarFile):
            member = tarfile.TarInfo(prefix)
            member.mode = info.st_mode & 0o777
            member.mtime = int(info.st_mtime)
            if directory:
                member.type = tarfile.DIRTYPE
                container.addfile(member)
            else:
                member.size = info.st_size
                with os.fdopen(fd, "rb", closefd=False) as source:
                    container.addfile(member, source)
        elif directory:
            container.writestr(prefix + "/", b"")
        else:
            with os.fdopen(fd, "rb", closefd=False) as source, container.open(prefix, "w", force_zip64=True) as target:
                shutil.copyfileobj(source, target, 1024 * 1024)
        if directory:
            for child in sorted(os.listdir(fd)):
                pack(container, fd, child, "/".join(parts + [leaf(child)]), counter)
    finally:
        os.close(fd)


def extract(container, target):
    zip_archive = isinstance(container, zipfile.ZipFile)
    members = container.infolist() if zip_archive else container
    total = 0
    for count, member in enumerate(members, 1):
        if count > MAX_MEMBERS:
            raise ValueError("Archive exceeds the file count limit.")
        name = member.filename if zip_archive else member.name
        if name.startswith("/"):
            raise ValueError("Archive contains an absolute path: %r" % name)
        # A leading './' is common in tar archives made from the current directory.
        while name.startswith("./"):
            name = name[2:]
        directory = member.is_dir() if zip_archive else member.isdir()
        if directory and name in ("", "."):
            continue
        dest = target.joinpath(*name_parts(name))
        if zip_archive:
            kind = stat.S_IFMT(member.external_attr >> 16)
            if kind not in (0, stat.S_IFDIR if directory else stat.S_IFREG):
                raise ValueError("Archive contains a link or special file: %r" % name)
            size = member.file_size
        else:
            if not (directory or member.isreg()) or member.issparse():
                raise ValueError("Archive contains a link, sparse or special file: %r" % name)
            size = member.size
        if size < 0 or size > MAX_EXTRACTED - total:
            raise ValueError("Extracted files would exceed the 16 GiB limit.")
        total += size
        if directory:
            dest.mkdir(mode=0o700, exist_ok=True, parents=True)
        else:
            dest.parent.mkdir(mode=0o700, exist_ok=True, parents=True)
            source = container.open(member) if zip_archive else container.extractfile(member)
            with closing(source), dest.open("xb") as output:
                remaining = size
                while remaining:
                    block = source.read(min(1024 * 1024, remaining))
                    if not block:
                        raise ValueError("Truncated archive member: %r" % name)
                    output.write(block)
                    remaining -= len(block)
                if source.read(1):
                    raise ValueError("Archive member size mismatch.")
            if not zip_archive:
                dest.chmod(0o600 | (member.mode & 0o100))


def run(job):
    folder = Path(job["folder"])
    output = folder / leaf(job["output"])
    entries = [leaf(item) for item in job["entries"]]
    if os.path.lexists(output):
        raise FileExistsError("The destination already exists. Choose a different name.")
    if job["mode"] == "extract":
        archive = folder / entries[0]
        if not stat.S_ISREG(archive.lstat().st_mode):
            raise ValueError("Choose a regular archive file.")
        fd = os.open(archive, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, "rb") as source:
            if not stat.S_ISREG(os.fstat(fd).st_mode):
                raise ValueError("Archive changed type.")
            # Extract privately. Only the finished tree becomes visible at its final name.
            with tempfile.TemporaryDirectory(dir=folder, prefix=".vexssh-unpack-") as staging:
                content = Path(staging) / "content"
                content.mkdir(mode=0o700)
                reader = zipfile.ZipFile(source) if archive.name.lower().endswith(".zip") else tarfile.open(fileobj=source, mode="r|gz")
                with reader:
                    extract(reader, content)
                output.mkdir(mode=0o700)  # reserve exclusively, including against concurrent archive jobs
                reservation = output.lstat()
                try:
                    content.rename(output)
                except OSError:
                    # Only remove our own empty reservation. Never remove someone else's contents.
                    if os.path.samestat(reservation, output.lstat()):
                        output.rmdir()
                    raise
        return
    folder_fd = os.open(folder, os.O_DIRECTORY | os.O_RDONLY)
    try:
        with tempfile.NamedTemporaryFile(dir=folder, prefix=".vexssh-archive-") as staged:
            container = (zipfile.ZipFile(staged, "w", zipfile.ZIP_DEFLATED)
                         if job["mode"] == "zip" else tarfile.open(fileobj=staged, mode="w:gz"))
            with container:
                counter = [0]
                for name in entries:
                    pack(container, folder_fd, name, name, counter)
            staged.flush()
            os.fsync(staged.fileno())
            os.link(staged.name, output)  # atomic publication, fails if another operation won
    finally:
        os.close(folder_fd)


def heartbeat(stopped):
    while not stopped.wait(2):
        print("WORKING", flush=True)


if __name__ == "__main__":
    stopped = threading.Event()
    threading.Thread(target=heartbeat, args=(stopped,), daemon=True).start()
    try:
        run(json.loads(base64.b64decode(sys.argv[1], validate=True)))
    except (ValueError, KeyError, OSError, EOFError, tarfile.TarError, zipfile.BadZipFile, RuntimeError) as error:
        sys.exit(str(error))
    finally:
        stopped.set()
