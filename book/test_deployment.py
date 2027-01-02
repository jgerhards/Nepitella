import json
import secrets
import socket
import tempfile
from pathlib import Path
from types import SimpleNamespace
from unittest import TestCase

from book.deployment import hostname, proxy_boundary, runtime
from deploy.setup import edge, generate, project


def image(n):
    return "demo/example@sha256:" + str(n) * 64


class DeploymentTests(TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.profiles = {
            "stable": ("cook.example", image(1), "chef", "de"),
            "development": ("test.example", image(2), "chef", "en"),
        }

    def test_isolation(self):
        dest = self.root / "install"
        generate(dest, self.profiles, image(3), image(4))
        with self.assertRaises(ValueError):
            generate(dest, self.profiles, image(3), image(4))
        values = set()
        for mode in self.profiles:
            path = dest / mode
            cfg = json.loads((path / "compose.yaml").read_text())
            web = cfg["services"]["web"]
            self.assertTrue(cfg["networks"]["default"]["internal"])
            self.assertFalse(
                any("ports" in service for service in cfg["services"].values())
            )
            self.assertEqual("backup-reset" in cfg["services"], mode == "development")
            self.assertEqual(web["secrets"], ["django", "application"])
            self.assertNotIn("postgres", web["secrets"])
            self.assertEqual((path / "secrets").stat().st_mode & 0o777, 0o700)
            for secret in (path / "secrets").iterdir():
                values.add(secret.read_text().strip())
            self.assertEqual(
                runtime(
                    web["environment"], mode == "development", path / "secrets", []
                )["role"],
                "nepitella_app",
            )
            with self.assertRaises(ValueError):
                runtime(web["environment"], mode != "development", path / "secrets", [])
        self.assertEqual(len(values), 6)
        proxy = json.loads((dest / "edge/compose.yaml").read_text())
        self.assertTrue(proxy["services"]["proxy"]["ports"][0].startswith("127.0.0.1:"))
        self.assertNotIn("database", str(proxy))
        self.assertIn("tls internal", (dest / "edge/Caddyfile").read_text())

    def test_bad_profiles(self):
        for host in (
            "*.example",
            "x/y",
            "bad.example\nother",
            "localhost",
            "x.example:8443",
        ):
            with self.assertRaises(ValueError):
                hostname(host)
        with self.assertRaises(ValueError):
            project("stable", "cook.example", "latest", image(3))
        with self.assertRaises(ValueError):
            edge(
                {"stable": "cook.example", "development": "cook.example"},
                image(4),
                False,
                "",
            )
        with self.assertRaises(ValueError):
            edge({"development": "test.example"}, image(4), True, "::/0")
        with self.assertRaises(ValueError):
            runtime({"NEPITELLA_DEMO_RESET": "1"}, False, self.root, [])
        key = secrets.token_hex(48)
        for file in ("django", "application", "postgres"):
            (self.root / file).write_text(key)
        env = {"NEPITELLA_PROFILE": "stable", "COOKBOOK_HOST": "cook.example"}
        with self.assertRaises(ValueError):
            runtime(env, False, self.root, [])
        with self.assertRaises(ValueError):
            runtime(
                {**env, "NEPITELLA_BOOTSTRAP": "migrate"},
                False,
                self.root,
                ["gunicorn"],
            )

    def test_boundary(self):
        app = proxy_boundary(lambda env, _: env["REMOTE_ADDR"], "cook.example")
        env = {
            "gunicorn.socket": SimpleNamespace(family=socket.AF_UNIX),
            "HTTP_X_NEPITELLA_PEER": "::1",
            "HTTP_HOST": "cook.example",
            "HTTP_X_FORWARDED_PROTO": "https",
            "HTTP_X_FORWARDED_FOR": "untrusted",
        }
        for change in (
            {"HTTP_HOST": "other.example"},
            {"HTTP_X_FORWARDED_PROTO": "http"},
            {"gunicorn.socket": None},
            {"HTTP_X_NEPITELLA_PEER": "invalid"},
        ):
            self.assertEqual(
                app({**env, **change}, lambda *_: None), [b"Invalid proxy request"]
            )
        self.assertEqual(app(env, None), "::1")
        self.assertNotIn("HTTP_X_FORWARDED_FOR", env)

    def test_public_template_is_explicit_and_demo_is_restricted(self):
        projects = {name: data[0] for name, data in self.profiles.items()}
        proxy, config = edge(projects, image(4), True, "2001:db8::/64")
        self.assertIn("@outsider not remote_ip 2001:db8::/64", config)
        self.assertIn("respond @outsider 403", config)
        self.assertEqual(config.count("header_up X-Nepitella-Peer {remote_host}"), 2)
        self.assertNotIn("tls internal", config)
        self.assertEqual(proxy["services"]["proxy"]["ports"], ["443:8443"])
        dest = self.root / "stable-only"
        generate(dest, {"stable": self.profiles["stable"]}, image(3), image(4))
        self.assertFalse((dest / "development").exists())
        self.assertNotIn("reset", (dest / "stable/compose.yaml").read_text())
        self.assertNotIn("development", (dest / "edge/Caddyfile").read_text())

    def test_migration_credentials_are_limited_to_migration_command(self):
        for file in ("django", "postgres"):
            (self.root / file).write_text(secrets.token_hex(48))
        env = {
            "NEPITELLA_PROFILE": "stable",
            "COOKBOOK_HOST": "cook.example",
            "NEPITELLA_BOOTSTRAP": "migrate",
        }
        argv = ["django", "migrate", "--noinput"]
        self.assertEqual(runtime(env, False, self.root, argv)["role"], "postgres")
        with self.assertRaises(ValueError):
            runtime({**env, "DB_USER": "postgres"}, False, self.root, argv)
        (self.root / "postgres").write_text("invalid")
        with self.assertRaises(ValueError):
            runtime(env, False, self.root, argv)
