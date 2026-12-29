"""One-purpose demo service. The web process never mounts the archive directory."""

import fcntl
import logging
import os
import re
import socket
import socketserver
from pathlib import Path

SOCKET = "/run/nepitella-reset/worker.sock"
ARCHIVE = re.compile(r"[0-9]{8}T[0-9]{6}Z[.]enc")
logger = logging.getLogger(__name__)


class Handler(socketserver.BaseRequestHandler):
    def handle(self):
        channel = self.request
        channel.settimeout(30)
        root = self.server.root
        try:
            if channel.recv(1) != b"P":
                return
            # Same inode as backup.sh. Never accept filesystem paths from a client.
            with os.fdopen(
                os.open(root / "lock", os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600),
                "r+",
            ) as lock:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                files = [
                    p
                    for p in root.iterdir()
                    if ARCHIVE.fullmatch(p.name) and not p.is_symlink() and p.is_file()
                ]
                channel.sendall(b"R")
                # Disconnect, timeout or DB rollback must leave all archives intact.
                if channel.recv(1) != b"C":
                    return
                for path in files:
                    path.unlink()
                channel.sendall(b"K")
        except BlockingIOError:
            return
        except OSError:
            logger.exception("Demo backup cleanup failed")


class ResetServer(socketserver.UnixStreamServer):
    def __init__(self, path, root):
        self.root = Path(root)
        super().__init__(str(path), Handler)
        os.chmod(path, 0o660)


def prepare(path):
    channel = socket.socket(socket.AF_UNIX)
    try:
        channel.settimeout(3)
        channel.connect(str(path))
        channel.sendall(b"P")
        if channel.recv(1) != b"R":
            raise OSError("Backup service busy")
        return channel
    except OSError:
        channel.close()
        raise


def finish(channel, response):
    with channel:
        try:
            channel.sendall(b"C")
            if channel.recv(1) == b"K":
                return
        except OSError:
            logger.exception("Could not verify backup cleanup")
    response.status_code = 409
    response["Content-Type"] = "text/plain"
    response.content = "Demo data reset, but backup deletion could not be verified. Check the backup service."


if __name__ == "__main__":
    if os.getenv("NEPITELLA_DEMO_RESET") != "1":
        raise SystemExit("Demo reset disabled")
    logging.basicConfig(level=logging.INFO)
    path = Path(SOCKET)
    if path.is_socket():
        path.unlink()
    with ResetServer(path, "/archives") as server:
        server.serve_forever()
