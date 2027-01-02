"""Offline deployment planner. Never starts Docker or changes a host."""

import argparse
import ipaddress
import json
import os
import re
import secrets
import tempfile
from pathlib import Path

from book.deployment import hostname

SOURCE = Path(__file__).resolve().parents[1]


def pinned(value):
    if (
        not re.fullmatch(r"[a-z0-9][a-z0-9._/-]*@sha256:[0-9a-f]{64}", value)
        or ".." in value
    ):
        raise ValueError("Supply an immutable image reference with a SHA-256 digest")
    return value


def service(image, cpus, memory, pids=128):
    return {
        "image": pinned(image),
        "cpus": cpus,
        "mem_limit": memory,
        "pids_limit": pids,
        "restart": "unless-stopped",
        "security_opt": ["no-new-privileges:true"],
        "logging": {"driver": "local", "options": {"max-size": "10m", "max-file": "3"}},
    }


def probe(command):
    return {
        "test": ["CMD", *command],
        "timeout": "6s",
        "interval": "20s",
        "retries": 4,
        "start_period": "15s",
    }


def project(mode, host, image, postgres):
    if mode not in ("stable", "development"):
        raise ValueError("Unknown environment")
    demo = mode == "development"
    name = "nepitella-" + mode
    isolated = {
        "read_only": True,
        "cap_drop": ["ALL"],
        "tmpfs": ["/run/transient:size=96m,mode=1777,noexec,nosuid,nodev"],
    }
    env = {
        "PYTHONPATH": "/app",
        "TMPDIR": "/run/transient",
        "COOKBOOK_HOST": hostname(host),
        "NEPITELLA_PROFILE": mode,
        "NEPITELLA_DEMO_RESET": str(int(demo)),
    }
    db = {
        **service(postgres, 0.75, "512m", 256),
        "environment": {"POSTGRES_PASSWORD_FILE": "/run/secrets/postgres"},
        "secrets": ["postgres"],
        "volumes": ["database:/var/lib/postgresql/data"],
        "command": [
            "postgres",
            "-c",
            "max_connections=30",
            "-c",
            "shared_buffers=64MB",
            "-c",
            "work_mem=4MB",
        ],
        "healthcheck": probe(["pg_isready", "-U", "postgres"]),
    }
    web = {
        **service(image, 1, "768m"),
        **isolated,
        "environment": env,
        "secrets": ["django", "application"],
        "volumes": ["media:/data", "gateway:/run/web"],
        "depends_on": {"db": {"condition": "service_healthy"}},
        "command": [
            "gunicorn",
            "--bind=unix:/run/web/app.sock",
            "--workers=2",
            "--timeout=30",
            "--graceful-timeout=25",
            "--max-requests=1000",
            "--max-requests-jitter=100",
            "wsgi:application",
        ],
        "healthcheck": probe(["python", "-m", "book.deployment"]),
    }
    migration = {
        **service(image, 1, "512m"),
        **isolated,
        "restart": "no",
        "profiles": ["maintenance"],
        "environment": {**env, "NEPITELLA_BOOTSTRAP": "migrate"},
        "secrets": ["django", "postgres"],
        "command": ["python", "-m", "django", "migrate", "--noinput"],
    }
    services = {"db": db, "web": web, "migrate": migration}
    volumes = {"database": {}, "media": {}, "gateway": {"name": name + "-gateway"}}
    if demo:
        volumes["reset"] = {}
        web["volumes"].append("reset:/run/nepitella-reset:ro")
        services["backup-reset"] = {
            **service(image, 0.15, "64m", 16),
            **isolated,
            "network_mode": "none",
            "user": "1000:10001",
            "environment": {"NEPITELLA_DEMO_RESET": "1"},
            "command": ["python", "-m", "book.backup_reset"],
            "volumes": ["reset:/run/nepitella-reset", "./backups:/archives"],
            "healthcheck": probe(["test", "-S", "/run/nepitella-reset/worker.sock"]),
        }
    return {
        "name": name,
        "services": services,
        "networks": {"default": {"internal": True}},
        "volumes": volumes,
        "secrets": {
            k: {"file": "./secrets/" + k} for k in ("django", "application", "postgres")
        },
    }


def edge(hosts, image, public, network):
    if len(set(hosts.values())) != len(hosts):
        raise ValueError("Each deployment needs a different hostname")
    prefix = "" if public else "127.0.0.1:"
    proxy = {
        **service(image, 0.5, "256m"),
        "read_only": True,
        "cap_drop": ["ALL"],
        "ports": [prefix + "443:8443"],
        "volumes": [
            "./Caddyfile:/etc/caddy/Caddyfile:ro",
            "tls:/data",
            "config:/config",
        ],
    }
    volumes = {"tls": {}, "config": {}}
    config = """{
    admin off
    auto_https disable_redirects
    https_port 8443
    servers {
        protocols h1 h2
        timeouts {
            read_body 30s
            read_header 10s
            idle 60s
        }
    }
}
"""
    for mode, domain in hosts.items():
        if mode not in ("stable", "development"):
            raise ValueError("Invalid target")
        volumes[mode] = {"external": True, "name": "nepitella-" + mode + "-gateway"}
        proxy["volumes"].append(f"{mode}:/upstream/{mode}:ro")
        config += hostname(domain) + " {\n"
        if not public:
            config += "    tls internal\n"
        if mode == "development" and public:
            cidr = ipaddress.ip_network(network)
            if cidr.prefixlen == 0:
                raise ValueError("Development requires a restricted tester network")
            config += f"    @outsider not remote_ip {cidr}\n    respond @outsider 403\n"
        config += (
            """    request_body {
        max_size 9000000
    }
    reverse_proxy unix//upstream/"""
            + mode
            + """/app.sock {
        header_up Host """
            + domain
            + """
        header_up X-Forwarded-Proto https
        header_up X-Nepitella-Peer {remote_host}
        header_up -Forwarded
        header_up -X-Forwarded-Host
        transport http {
            dial_timeout 5s
            response_header_timeout 35s
        }
    }
}
"""
        )
    return {
        "name": "nepitella-edge",
        "services": {"proxy": proxy},
        "volumes": volumes,
    }, config


def dump(path, content):
    path.write_text(
        json.dumps(content, indent=2) + "\n" if isinstance(content, dict) else content,
        encoding="utf-8",
    )


def generate(root, profiles, postgres, caddy, public=False, network=""):
    if set(profiles) not in ({"stable"}, {"stable", "development"}):
        raise ValueError("Stable is required")
    if len({item[1] for item in profiles.values()}) != len(profiles):
        raise ValueError("Use separately built stable and demo images")
    proxy, config = edge({k: v[0] for k, v in profiles.items()}, caddy, public, network)
    root = root.resolve()
    if root == SOURCE or SOURCE in root.parents or root.exists():
        raise ValueError("Choose a new directory outside the checkout")
    with tempfile.TemporaryDirectory(dir=root.parent) as temp:
        stage = Path(temp) / "bundle"
        stage.mkdir(mode=0o700)
        for mode, (host, image, admin, language) in profiles.items():
            if not re.fullmatch(
                "[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,63}", admin
            ) or language not in ("en", "de"):
                raise ValueError("Invalid administrator or language")
            target = stage / mode
            target.mkdir(mode=0o700)
            dump(target / "compose.yaml", project(mode, host, image, postgres))
            dump(
                target / "admin.json",
                {"username": admin, "language": language, "profile": mode},
            )
            (target / "secrets").mkdir(mode=0o700)
            for name in ("application", "postgres", "django"):
                secret = target / "secrets" / name
                dump(secret, secrets.token_hex(48) + "\n")
                # Parent dir is owner-only. Compose mounts individual files for non-root readers.
                secret.chmod(0o444)
            dump(target / "backup.key", secrets.token_hex(48) + "\n")
            (target / "backup.key").chmod(0o600)
            (target / "backups").mkdir(mode=0o700)
            for name in ("runtime-grants.sql", "backup.sh"):
                dump(target / name, (SOURCE / name).read_text())
            for name in ("initialize.sh", "admin.py"):
                dump(target / name, (SOURCE / "deploy" / name).read_text())
            for name in ("admin.py", "admin.json"):
                (target / name).chmod(0o444)
            (target / "backup.sh").chmod(0o700)
        folder = stage / "edge"
        folder.mkdir(mode=0o700)
        dump(folder / "compose.yaml", proxy)
        dump(folder / "Caddyfile", config)
        (folder / "Caddyfile").chmod(0o444)
        stage.rename(root)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--public-https", action="store_true")
    parser.add_argument("--with-development", action="store_true")
    parser.add_argument("--demo", action="store_true")
    args = parser.parse_args()
    if args.demo != args.with_development:
        parser.error(
            "Use --demo and --with-development together. Stable never supports reset."
        )
    os.umask(0o077)
    profiles = {}
    for mode in ["stable", "development"] if args.demo else ["stable"]:
        print(mode)
        profiles[mode] = (
            hostname(input("DNS name: ").strip().lower()),
            pinned(input("Reviewed application image@sha256:digest: ").strip()),
            input("Initial admin username: ").strip(),
            input("Initial language [en/de]: ").strip() or "en",
        )
    postgres = pinned(input("PostgreSQL 17 Alpine image@sha256:digest: ").strip())
    caddy = pinned(input("Caddy 2.10+ image@sha256:digest: ").strip())
    network = (
        input("Allowed tester CIDR: ").strip()
        if args.demo and args.public_https
        else ""
    )
    print(
        "Generate files only:",
        ", ".join(profiles),
        "public HTTPS" if args.public_https else "private loopback HTTPS",
    )
    if input("Type generate to write a new bundle: ") == "generate":
        generate(args.output, profiles, postgres, caddy, args.public_https, network)
        print("Bundle created. No services started.")


if __name__ == "__main__":
    main()
