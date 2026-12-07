"""Run the real Rust archive dispatcher over a private loopback SSH transport.

Usage: python archive-ssh.py POSIX_PYTHON cargo test ... archive_roundtrip_over_verified_ssh -- --ignored
On Windows, use MSYS Python as POSIX_PYTHON. The fixture accepts only the
project archive helper with jobs confined to the generated temporary directory.
"""
import asyncio
import base64
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
import tempfile

import asyncssh


async def main():
    interpreter = Path(sys.argv[1]).resolve()
    helper_env = os.environ.copy()
    if os.name == "nt":
        git = shutil.which("git")
        paths = [str(interpreter.parent)]
        if git:
            paths.append(str(Path(git).resolve().parents[1] / "usr/bin"))
        helper_env["PATH"] = os.pathsep.join([*paths, helper_env["PATH"]])
        helper_env["MSYS"] = "winsymlinks:sys"
    helper = (Path(__file__).resolve().parents[1] / "src-tauri/src/remote_archive.py").read_bytes()
    password = secrets.token_urlsafe(20)
    key = asyncssh.generate_private_key("ssh-ed25519")
    with tempfile.TemporaryDirectory() as temporary:
        root = Path(temporary)
        source = root / "owner's; files [old]"
        source.mkdir()
        (source / "empty").mkdir()
        sample = bytes(range(256)) * 11
        filename = "staff's notes; [1].bin"
        (source / filename).write_bytes(sample)
        folder = (subprocess.check_output([interpreter.with_name("cygpath.exe"), "-u", root], text=True, env=helper_env).strip()
                  if os.name == "nt" else str(root))

        class Server(asyncssh.SSHServer):
            def begin_auth(self, username):
                return True

            def password_auth_supported(self):
                return True

            def validate_password(self, username, supplied):
                return username == "fixture" and secrets.compare_digest(password, supplied)

        async def execute(process):
            match = re.fullmatch(r"python3 -I - ([A-Za-z0-9+/=]+)", process.command or "")
            script = await process.stdin.readexactly(len(helper))
            if not match or script != helper or await process.stdin.read(1) or json.loads(base64.b64decode(match[1])).get("folder") != folder:
                print(f"Fixture rejected request (command {bool(match)}, helper {script == helper}).", flush=True)
                process.exit(1)
                return
            child = await asyncio.create_subprocess_exec(
                interpreter, "-I", "-", match[1], stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT, env=helper_env)
            output, _ = await child.communicate(script)
            if child.returncode and not output:
                print(f"Fixture interpreter exited {child.returncode} with no diagnostic.", flush=True)
            process.stdout.write(output)
            process.exit(child.returncode)

        server = await asyncssh.listen("127.0.0.1", 0, server_factory=Server,
            server_host_keys=[key],process_factory=execute,encoding=None)
        try:
            fixture = root / "connection.json"
            fixture.write_text(json.dumps({"port":server.get_port(),"password":password,"folder":folder,
                                           "fingerprint":key.get_fingerprint()}))
            test = await asyncio.create_subprocess_exec(*sys.argv[2:], env={
                **os.environ,"VEXSSH_TEST_ARCHIVE":str(fixture)})
            code = await test.wait()
            if code:
                raise SystemExit(code)
            for fmt in ("zip", "tar.gz"):
                extracted = root / ("unpacked " + fmt) / source.name
                assert (extracted / "empty").is_dir()
                assert (extracted / filename).read_bytes() == sample
            print("Verified ZIP and tar.gz bytes, quoted names, empty directories and no overwrite over SSH.")
        finally:
            server.close()
            await server.wait_closed()


if __name__ == "__main__":
    asyncio.run(main())
