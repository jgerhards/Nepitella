"""Fail closed for generated deployments. Private legacy installs keep their own worker."""

import http.client
import ipaddress
import os
import re
import socket
import sys


def hostname(value):
    if not re.fullmatch(
        r"(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}", value
    ):
        raise ValueError("Use an exact DNS hostname without port, wildcard, or path")
    return value


def runtime(env, demo_image, root, argv):
    mode = env.get("NEPITELLA_PROFILE")
    flag = env.get("NEPITELLA_DEMO_RESET", "0")
    if flag not in ("0", "1") or (flag == "1" and not demo_image):
        raise ValueError("Incompatible demo setting")
    if mode is None:
        return {}
    if (
        mode not in ("stable", "development")
        or (mode == "development") != demo_image
        or demo_image != (flag == "1")
    ):
        raise ValueError("Deployment profile does not match the application image")
    if any(
        key in env
        for key in (
            "SECRET_KEY",
            "APP_PASSWORD",
            "POSTGRES_PASSWORD",
            "DB_USER",
            "DEBUG",
            "FORWARDED_ALLOW_IPS",
            "GUNICORN_CMD_ARGS",
        )
    ):
        raise ValueError("Unexpected deployment overrides")
    host = hostname(env["COOKBOOK_HOST"])

    def read(name):
        value = (root / name).read_text(encoding="ascii").strip()
        if not re.fullmatch("[0-9a-f]{96}", value) or len(set(value)) < 12:
            raise ValueError("Invalid deployment secret")
        return value

    migrating = env.get("NEPITELLA_BOOTSTRAP") == "migrate"
    if migrating and argv[1:] != ["migrate", "--noinput"]:
        raise ValueError("Administrator database access is restricted to migrations")
    key = read("django")
    password = read("postgres" if migrating else "application")
    if key == password:
        raise ValueError("Secrets must be independent")
    return {
        "host": host,
        "profile": mode,
        "key": key,
        "password": password,
        "role": "postgres" if migrating else "nepitella_app",
    }


def proxy_boundary(app, host):
    def trusted(environ, start_response):
        try:
            if (
                getattr(environ.get("gunicorn.socket"), "family", None)
                != socket.AF_UNIX
                or environ.get("HTTP_HOST") != host
                or environ.get("HTTP_X_FORWARDED_PROTO") != "https"
            ):
                raise ValueError
            peer = ipaddress.ip_address(environ.get("HTTP_X_NEPITELLA_PEER", ""))
        except ValueError:
            start_response("400 Bad Request", [("Content-Type", "text/plain")])
            return [b"Invalid proxy request"]
        environ["REMOTE_ADDR"] = str(peer)
        environ.pop("HTTP_X_FORWARDED_FOR", None)
        environ.pop("HTTP_X_FORWARDED_HOST", None)
        return app(environ, start_response)

    return trusted


def health():
    host = hostname(os.environ["COOKBOOK_HOST"])
    with socket.socket(socket.AF_UNIX) as channel:
        channel.settimeout(4)
        channel.connect("/run/web/app.sock")
        channel.sendall(
            (
                f"GET /login/ HTTP/1.1\r\nHost: {host}\r\nX-Forwarded-Proto: https\r\nX-Nepitella-Peer: ::1\r\nConnection: close\r\n\r\n"
            ).encode()
        )
        response = http.client.HTTPResponse(channel)
        response.begin()
        if response.status != 200:
            sys.exit(1)


if __name__ == "__main__":
    health()
