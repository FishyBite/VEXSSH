"""Exercise the actual libssh2 forwarding callback using a private loopback server and agent.

Run with the project's asyncssh test environment; arguments after this script
are the Rust test command. No keys from the workstation's agent are used.
"""
import asyncio
import base64
import json
import os
from pathlib import Path
import secrets
import struct
import sys
import tempfile
import uuid

import asyncssh
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat


def string(data):
    return struct.pack(">I", len(data)) + data


def split(data):
    length = int.from_bytes(data[:4], "big")
    return data[4:4 + length], data[4 + length:]


async def main():
    key = Ed25519PrivateKey.generate()
    public = key.public_key()
    blob = base64.b64decode(public.public_bytes(Encoding.OpenSSH, PublicFormat.OpenSSH).split()[1])

    class Agent(asyncio.Protocol):
        def connection_made(self, transport):
            self.transport = transport
            self.buffer = b""

        def data_received(self, data):
            self.buffer += data
            while len(self.buffer) >= 4 and len(self.buffer) >= 4 + int.from_bytes(self.buffer[:4], "big"):
                packet, self.buffer = split(self.buffer)
                if packet == b"\x0b":
                    response = b"\x0c\0\0\0\1" + string(blob) + string(b"fixture")
                elif packet[:1] == b"\x0d":
                    identity, rest = split(packet[1:])
                    challenge, _ = split(rest)
                    assert identity == blob
                    response = b"\x0e" + string(string(b"ssh-ed25519") + string(key.sign(challenge)))
                else:
                    raise AssertionError("Unexpected agent request")
                self.transport.write(string(response))

    password = secrets.token_urlsafe(24)
    host = asyncssh.generate_private_key("ssh-ed25519")
    verified = asyncio.Event()
    startup_checks = []

    class Server(asyncssh.SSHServer):
        def connection_made(self, connection):
            # This fixture opens the agent channel directly. Windows asyncio
            # cannot create the usual POSIX-domain socket on the server side.
            async def accept_forwarding():
                return True
            connection.create_agent_listener = accept_forwarding

        def begin_auth(self, username):
            return True

        def password_auth_supported(self):
            return True

        def validate_password(self, username, supplied):
            return username == "fixture" and secrets.compare_digest(password, supplied)

        def connection_requested(self, dest_host, dest_port, orig_host, orig_port):
            return dest_host == "127.0.0.1" and dest_port == echo_port

    async def remote(process):
        from asyncssh.stream import SSHUNIXStreamSession, SSHReader, SSHWriter
        if startup_checks:
            if len(startup_checks) == 1:
                assert not process.command
                mode = "skipStartup"
            else:
                assert process.command == "cd '/fixture' && exec \"${SHELL:-/bin/sh}\" -i"
                mode = "open here"
            assert (await process.stdin.readline()).rstrip("\r\n") == "manual-input"
            assert (await process.stdin.readline()).rstrip("\r\n") == "finish"
            startup_checks.append(mode)
            process.stdout.write("no-startup-verified\n")
            process.exit(0)
            return
        assert (await process.stdin.readline()).strip() == "fixture-start"
        for expected in ("clear", "cls", "  echo ✓"):
            assert (await process.stdin.readline()).rstrip("\r\n") == expected
        process.stdout.write("startup-received\n")
        connection = process.channel.get_connection()
        channel = connection.create_agent_channel()
        session = await channel.open(SSHUNIXStreamSession)
        reader, writer = SSHReader(session, channel), SSHWriter(session, channel)

        async def exchange(packet):
            writer.write(string(packet))
            length = int.from_bytes(await reader.readexactly(4), "big")
            return await reader.readexactly(length)

        assert await exchange(b"\x13") == b"\x05"  # Removing keys is denied by VEXSSH.
        identities = await exchange(b"\x0b")
        assert identities[:5] == b"\x0c\0\0\0\1" and split(identities[5:])[0] == blob
        challenge = secrets.token_bytes(48)
        response = await exchange(b"\x0d" + string(blob) + string(challenge) + bytes(4))
        assert response[:1] == b"\x0e"
        signature, _ = split(response[1:])
        algorithm, signature = split(signature)
        assert algorithm == b"ssh-ed25519"
        public.verify(split(signature)[0], challenge)
        writer.close()
        verified.set()
        process.stdout.write("forwarded-signature-verified\n")
        assert (await process.stdin.readline()).strip() == "finish"
        startup_checks.append("once")
        process.exit(0)

    async def echo_session(reader, writer):
        try:
            writer.write(await reader.readexactly(4))
            await writer.drain()
        finally:
            writer.close()

    with tempfile.TemporaryDirectory() as tmp:
        loop = asyncio.get_running_loop()
        if os.name == "nt":
            endpoint = r"\\.\pipe\vexssh-fixture-" + uuid.uuid4().hex
            agents = await loop.start_serving_pipe(Agent, endpoint)
        else:
            endpoint = str(Path(tmp, "agent"))
            agents = [await loop.create_unix_server(Agent, endpoint)]
        echo = await asyncio.start_server(echo_session, "127.0.0.1", 0)
        echo_port = echo.sockets[0].getsockname()[1]
        server = await asyncssh.listen("127.0.0.1", 0, server_factory=Server, server_host_keys=[host], process_factory=remote)
        try:
            config = Path(tmp, "fixture.json")
            config.write_text(json.dumps({"port":server.get_port(),"echoPort":echo_port,"password":password,"fingerprint":host.get_fingerprint()}))
            child = await asyncio.create_subprocess_exec(*sys.argv[1:], env={**os.environ, "SSH_AUTH_SOCK":endpoint,"VEXSSH_TEST_AGENT":str(config)})
            code = await child.wait()
            if code or not verified.is_set():
                raise SystemExit(code or 1)
            assert startup_checks == ["once", "skipStartup", "open here"], startup_checks
            print("Verified startup exactly once, skipped connections and opening a directory.")
        finally:
            server.close()
            await server.wait_closed()
            echo.close()
            await echo.wait_closed()
            for agent in agents:
                agent.close()


if __name__ == "__main__":
    asyncio.run(main())
