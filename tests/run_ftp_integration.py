"""Run VEXSSH's native FTP and explicit FTPS tests on disposable loopback servers.

Requires pyftpdlib, pyOpenSSL and cryptography in an isolated Python environment.
Pass the path of the compiled vexssh_lib test binary as the first argument.
"""

import datetime
import ipaddress
import os
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID
from pyftpdlib.authorizers import DummyAuthorizer
from pyftpdlib.handlers import FTPHandler, TLS_FTPHandler
from pyftpdlib.ioloop import IOLoop
from pyftpdlib.servers import FTPServer


def certificates(root):
    """Issue a one-use localhost certificate, never adding it to Windows trust."""
    now = datetime.datetime.now(datetime.timezone.utc)
    ca = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    leaf = rsa.generate_private_key(public_exponent=65537, key_size=2048)

    def name(label):
        return x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, label)])

    def issue(label, key, is_root):
        builder = (
            x509.CertificateBuilder()
            .subject_name(name(label))
            .issuer_name(name("VEXSSH fixture"))
            .public_key(key.public_key())
            .serial_number(x509.random_serial_number())
            .not_valid_before(now - datetime.timedelta(hours=1))
            .not_valid_after(now + datetime.timedelta(days=1))
            .add_extension(x509.BasicConstraints(ca=is_root, path_length=None), critical=True)
        )
        if not is_root:
            builder = builder.add_extension(
                x509.SubjectAlternativeName([x509.IPAddress(ipaddress.ip_address("127.0.0.1"))]),
                critical=False,
            )
        return builder.sign(ca, hashes.SHA256()).public_bytes(serialization.Encoding.PEM)

    (root / "ca.pem").write_bytes(issue("VEXSSH fixture", ca, True))
    (root / "cert.pem").write_bytes(issue("127.0.0.1", leaf, False))
    (root / "key.pem").write_bytes(leaf.private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption(),
    ))


def main(binary):
    with tempfile.TemporaryDirectory(prefix="vexssh-ftp-test-") as tmp:
        root = Path(tmp)
        files = root / "files"
        files.mkdir()
        certificates(root)
        users = DummyAuthorizer()
        users.add_user("fixture", "fixture-only", str(files), perm="elradfmwMT")
        FTPHandler.authorizer = users
        TLS_FTPHandler.authorizer = users
        TLS_FTPHandler.certfile = str(root / "cert.pem")
        TLS_FTPHandler.keyfile = str(root / "key.pem")
        TLS_FTPHandler.tls_control_required = True
        TLS_FTPHandler.tls_data_required = True
        servers = []
        try:
            env = dict(os.environ, VEXSSH_TEST_FTPS_CA=str(root / "ca.pem"))
            for protocol, handler in [("FTP", FTPHandler), ("FTPS", TLS_FTPHandler)]:
                server = FTPServer(("127.0.0.1", 0), handler, ioloop=IOLoop())
                servers.append(server)
                env[f"VEXSSH_TEST_{protocol}_PORT"] = str(server.socket.getsockname()[1])
                threading.Thread(target=server.serve_forever, daemon=True).start()
            subprocess.run([binary, "ftp::tests", "--nocapture"], env=env, check=True, timeout=60)
            for name in ("round-trip-ftp.txt", "round-trip-explicit.txt"):
                assert (files / name).read_bytes() == b"VEXSSH FTP round trip"
            assert not list(files.glob("*.part"))
        finally:
            for server in servers:
                server.close_all()


if __name__ == "__main__":
    main(sys.argv[1])
