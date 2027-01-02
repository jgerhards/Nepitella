import fcntl
import tempfile
import time
from pathlib import Path
from threading import Thread
from unittest.mock import patch

import pyotp
from django.test import Client, TestCase, override_settings

from . import backup_reset
from .models import AmountTerm, Format, Ingredient, Language, Preferences, Recipe, User
from .views import cipher


@override_settings(ALLOWED_HOSTS=["testserver"])
class ControlTests(TestCase):
    def backup_service(self, root):
        socket_path = root / "worker.sock"
        server = backup_reset.ResetServer(socket_path, root)
        thread = Thread(target=server.serve_forever, args=(0.02,), daemon=True)
        thread.start()
        self.addCleanup(server.server_close)
        self.addCleanup(thread.join)
        self.addCleanup(server.shutdown)
        self.enterContext(patch.object(backup_reset, "SOCKET", str(socket_path)))

    def setUp(self):
        self.admin = User.objects.create_user(
            "admin", pk=1, is_staff=True, is_superuser=True
        )
        self.other = User.objects.create_user("manager", pk=2, is_staff=True)
        for user in [self.admin, self.other]:
            Preferences.objects.create(user=user, secret="enrolled", manager=True)
        self.verify(self.admin)

    def verify(self, user):
        self.client.force_login(user)
        session = self.client.session
        session["fresh"] = int(time.time())
        session["verified"] = True
        session.save()

    def api(self, action, **values):
        return self.client.post("/api/", dict(action=action, **values), secure=True)

    def test_tls_csrf_and_staff_verification(self):
        self.assertEqual(self.client.get("/").status_code, 301)
        response = self.client.get("/", secure=True)
        self.assertContains(response, 'data-username="admin"')
        self.assertIn("frame-ancestors 'none'", response["Content-Security-Policy"])
        self.assertEqual(response["X-Content-Type-Options"], "nosniff")
        client = Client(enforce_csrf_checks=True)
        client.force_login(self.admin)
        self.assertEqual(
            client.post("/api/", {"action": "ingredient"}, secure=True).status_code, 403
        )
        self.client.logout()
        self.client.force_login(self.admin)
        self.assertEqual(self.api("ingredient", name="Salt").status_code, 403)

    def test_catalog_permissions_and_literal_names(self):
        self.verify(self.other)
        item = self.api(
            "ingredient", name="Egg", aliases="Eggs, Ei", unit="Stück", policy="whole"
        ).json()["ingredients"][0]
        self.assertEqual(item["aliases"], ["Eggs", "Ei"])
        self.assertEqual(self.api("ingredient", name="ei").status_code, 409)
        self.assertEqual(
            self.api("ingredient", name="Flour", policy="bad").status_code, 400
        )
        self.assertEqual(
            self.api(
                "ingredient", id=item["id"], name="Egg", aliases="Eier", policy="up"
            ).status_code,
            200,
        )
        Preferences.objects.filter(user=self.other).update(manager=False)
        self.assertEqual(
            self.api("ingredient", id=item["id"], remove="yes").status_code, 403
        )
        self.verify(self.admin)
        self.assertEqual(
            self.api("ingredient", id=item["id"], remove="yes").json()["ingredients"],
            [],
        )

    def test_required_enrollment_and_recovery(self):
        client = Client()
        pw = "orange lemon tart"
        reader = User.objects.create_user("enrolling", password=pw)
        auth = {"username": reader.username, "password": pw}

        def signin(**fields):
            return client.post("/login/", {**auth, **fields}, secure=True)

        setup = signin()
        self.assertEqual(client.get("/", secure=True).status_code, 302)
        secret = setup.context["manual"]
        result = signin(code=pyotp.TOTP(secret).now())
        codes = result.context["codes"]
        self.assertEqual(len(codes), 8)
        self.assertNotIn(codes[0], reader.preferences.recovery)
        client.logout()
        self.assertIsNone(signin(recovery="bad").context.get("manual"))
        new = signin(recovery=codes[0]).context["manual"]
        self.assertNotEqual(secret, new)
        self.assertEqual(len(signin(code=pyotp.TOTP(new).now()).context["codes"]), 8)
        client.logout()
        self.assertIsNone(signin(recovery=codes[0]).context.get("manual"))

    def test_session_ownership_and_expiry(self):
        other = Client()
        other.force_login(self.admin)
        rows = self.api("sessions").json()["sessions"]
        self.assertEqual(len(rows), 2)
        token = next(x["id"] for x in rows if not x["current"])
        self.assertEqual(self.api("revoke_session", id="bad").status_code, 403)
        self.assertEqual(self.api("revoke_session", id=token).status_code, 200)
        self.assertEqual(other.get("/", secure=True).status_code, 302)
        session = self.client.session
        session["fresh"] = 0
        session.save()
        self.assertEqual(self.api("backup_schedule", hour=5).status_code, 428)
        session = self.client.session
        session["active_at"] = 1
        session.save()
        self.assertEqual(self.api("load").status_code, 302)

    def test_temporary_expiration_and_reactivation(self):
        from django.utils import timezone

        args = {
            "username": "fresh",
            "password": "honey crumble custard",
            "role": "visitor",
            "active": "yes",
        }
        self.assertEqual(self.api("account", **args).status_code, 200)
        user = User.objects.get(username="fresh")
        pref = user.preferences
        pref.temporary_until = timezone.now()
        pref.save()
        client = Client()
        self.assertContains(client.post("/login/", args, secure=True), "expired")
        args.update(id=user.pk, password="oatmeal blueberry crumble")
        self.assertEqual(self.api("account", **args).status_code, 200)
        secret = client.post("/login/", args, secure=True).context["manual"]
        args.update(new="maple fig", confirm="maple fig", code=pyotp.TOTP(secret).now())
        self.assertContains(client.post("/login/", args, secure=True), "Recovery codes")
        user.refresh_from_db()
        self.assertTrue(user.check_password("maple fig"))
        for active in ("no", "yes"):
            self.assertEqual(
                self.api(
                    "account", id=user.pk, role="visitor", active=active
                ).status_code,
                200,
            )
        self.assertEqual(client.get("/", secure=True).status_code, 302)
        self.assertTrue(Preferences.objects.get(pk=pref.pk).secret)

    def test_blocklist_and_throttling(self):
        import hashlib

        from django.test import RequestFactory

        from .views import acceptable, source_limited

        phrase = "unusual garden vegetables"
        with override_settings(
            BREACHED_DIGESTS={hashlib.sha256(phrase.encode()).hexdigest()}
        ):
            self.assertFalse(acceptable(phrase, True))
            self.assertFalse(acceptable("password2026!", True))
        request = RequestFactory().post(
            "/", REMOTE_ADDR="test-peer-" + str(time.time_ns())
        )
        with patch("book.views.time") as clock:
            clock.time.return_value = 900
            for _ in range(60):
                self.assertFalse(source_limited(request))
            self.assertTrue(source_limited(request))
            clock.time.return_value = 1200
            self.assertFalse(source_limited(request))

    def test_reauthentication(self):
        secret = pyotp.random_base32()
        self.admin.set_password("bread and potatoes")
        self.admin.save()
        Preferences.objects.filter(user=self.admin).update(
            secret=cipher.encrypt(secret.encode()).decode()
        )
        self.verify(self.admin)
        args = {"current": "bread and potatoes", "code": pyotp.TOTP(secret).now()}
        self.assertEqual(len(self.api("recovery_codes", **args).json()["codes"]), 8)
        self.assertEqual(self.api("reauth", **args).status_code, 400)
        self.verify(self.other)
        self.assertEqual(self.api("backup_schedule", hour=5).status_code, 403)

    def test_browser_policy_and_assets(self):
        for url in ("/", "/login/"):
            response = self.client.get(url, secure=True)
            self.assertNotIn("unsafe-inline", response["Content-Security-Policy"])
            self.assertNotIn("unsafe-eval", response["Content-Security-Policy"])
            self.assertNotRegex(
                response.content.decode(), r"(?i)\son\w+=|<script>|\sstyle="
            )
        for file in ("appearance.js", "app.css", "locale.js", "client.js"):
            response = self.client.get("/assets/" + file, secure=True)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response["X-Content-Type-Options"], "nosniff")
            self.assertTrue(b"".join(response.streaming_content))
        self.assertEqual(
            self.client.get("/assets/settings.py", secure=True).status_code, 404
        )
        self.assertEqual(
            self.client.post(
                "/api/", secure=True, CONTENT_LENGTH="9000001"
            ).status_code,
            413,
        )

    def test_invalid_input_and_hidden_media(self):
        import json
        from uuid import uuid4

        args = {"publish": "yes", "private": "no"}
        marker = f"![photo]({uuid4()})"
        Recipe.objects.create(owner=self.other, private=True, data={"comments": marker})
        for raw in (
            "{",
            "[]",
            json.dumps({"title": "x", "sections": "[null]"}),
            json.dumps({"title": "x" * 301}),
        ):
            self.assertEqual(self.api("save", data=raw, **args).status_code, 400)
        self.assertEqual(self.api("history", id="xyz").status_code, 400)
        self.assertEqual(
            self.api(
                "save", data=json.dumps({"title": "test", "comments": marker}), **args
            ).status_code,
            403,
        )
        self.assertFalse(Recipe.objects.filter(owner=self.admin).exists())
        data = {
            "title": "test",
            "ingredients": json.dumps(
                [{"name": "salt", "labels": ["salt"], "autoUnit": True}]
            ),
        }
        self.assertEqual(
            self.api("save", data=json.dumps(data), **args).status_code, 200
        )

    def test_image_metadata_and_invalid_upload(self):
        from io import BytesIO

        from django.core.files.uploadedfile import SimpleUploadedFile
        from PIL import Image

        from .views import picture

        source = BytesIO()
        Image.new("RGB", (1900, 100)).save(source, "JPEG", comment=b"private")
        result = picture(SimpleUploadedFile("test.jpg", source.getvalue()))
        with Image.open(result) as image:
            self.assertEqual(image.width, 1800)
            self.assertNotIn("comment", image.info)
            self.assertNotIn("exif", image.info)
        self.assertEqual(
            self.api("paste", image=SimpleUploadedFile("test.jpg", b"bad")).status_code,
            400,
        )

    def test_backup_schedule(self):
        self.assertEqual(self.api("load").json()["backupHour"], 3)
        for hour in ("", "24", "-1", "1;exit"):
            self.assertEqual(self.api("backup_schedule", hour=hour).status_code, 400)
        for hour in (0, 23):
            self.assertEqual(self.api("backup_schedule", hour=hour).status_code, 200)
            self.assertEqual(self.api("load").json()["backupHour"], hour)
        self.verify(self.other)
        self.assertIsNone(self.api("load").json()["backupHour"])
        self.assertEqual(self.api("backup_schedule", hour=4).status_code, 403)
        self.verify(self.admin)
        self.assertEqual(self.api("load").json()["backupHour"], 23)

    @override_settings(DEMO_RESET=True)
    def test_missing_demo_module_disables_reset(self):
        with patch("book.demo_reset.Path.is_file", return_value=False):
            self.assertFalse(self.api("load").json()["canReset"])
            self.assertEqual(self.api("demo_reset", stage="first").status_code, 403)

    def test_reset_disabled(self):
        self.assertEqual(self.api("demo_reset", stage="first").status_code, 403)

    @override_settings(DEMO_RESET=True)
    def test_demo_guard_and_reset(self):
        self.verify(self.other)
        self.assertEqual(self.api("demo_reset", stage="first").status_code, 403)
        self.verify(self.admin)
        parent = Recipe.objects.create(owner=self.other)
        Recipe.objects.create(owner=self.admin, parent=parent, private=True)
        Format.objects.create(name="Baking", fields="[]")
        Ingredient.objects.create(name="Salt")
        Language.objects.create(code="it", name="Italiano")
        self.assertEqual(
            self.api("demo_reset", stage="finish", confirmation="reset").status_code,
            400,
        )
        with tempfile.TemporaryDirectory() as tmp, override_settings(MEDIA_ROOT=tmp):
            root = Path(tmp)
            self.backup_service(root)
            archive = root / "20261229T031200Z.enc"
            archive.touch()
            unrelated = root / "other.enc"
            unrelated.touch()
            link = root / "20261228T031200Z.enc"
            link.symlink_to(unrelated)
            inline = Path(tmp) / "inline"
            inline.mkdir()
            image = inline / "test.jpg"
            image.touch()
            key = Path(tmp) / "server.key"
            key.touch()
            for word in ("RESET", "reset"):
                first = self.api("demo_reset", stage="first").json()["token"]
                second = self.api("demo_reset", stage="second", token=first).json()[
                    "token"
                ]
                with self.captureOnCommitCallbacks(execute=True):
                    result = self.api(
                        "demo_reset", stage="finish", token=second, confirmation=word
                    )
                if word == "RESET":
                    self.assertEqual(result.status_code, 400)
                    self.assertEqual(Recipe.objects.count(), 2)
                    self.assertTrue(image.exists())
                    self.assertTrue(archive.exists())
            self.assertEqual(result.status_code, 200)
            self.assertFalse(image.exists())
            self.assertFalse(archive.exists())
            self.assertTrue(unrelated.exists())
            self.assertTrue(link.is_symlink())
            self.assertTrue((root / "lock").exists())
            self.assertTrue(key.exists())
            self.assertEqual(
                self.api(
                    "demo_reset", stage="finish", token=second, confirmation="reset"
                ).status_code,
                400,
            )
        self.assertEqual(list(User.objects.all()), [self.admin])
        self.assertEqual(self.api("load").status_code, 200)
        for model in (Recipe, Format, AmountTerm, Ingredient):
            self.assertFalse(model.objects.exists())
        self.assertFalse(Language.objects.filter(pk="it").exists())

    @override_settings(DEMO_RESET=True)
    def test_expired_reset(self):
        token = self.api("demo_reset", stage="first").json()["token"]
        session = self.client.session
        session["reset_challenge"] = {**session["reset_challenge"], "until": 0}
        session.save()
        self.assertEqual(
            self.api("demo_reset", stage="second", token=token).status_code, 400
        )
        self.assertEqual(User.objects.count(), 2)

    @override_settings(DEMO_RESET=True)
    def test_backup_busy_aborts_reset(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.backup_service(root)
            archive = root / "20261229T031200Z.enc"
            archive.touch()
            with (root / "lock").open("w") as lock:
                fcntl.flock(lock, fcntl.LOCK_EX)
                first = self.api("demo_reset", stage="first").json()["token"]
                second = self.api("demo_reset", stage="second", token=first).json()[
                    "token"
                ]
                self.assertEqual(
                    self.api(
                        "demo_reset", stage="finish", token=second, confirmation="reset"
                    ).status_code,
                    409,
                )
            self.assertEqual(User.objects.count(), 2)
            with backup_reset.prepare(backup_reset.SOCKET):
                pass
            with backup_reset.prepare(backup_reset.SOCKET):
                self.assertTrue(archive.exists())

    def test_session_visibility(self):
        own = Recipe.objects.create(owner=self.admin, private=True)
        other = Recipe.objects.create(owner=self.other, private=True, draft=False)
        shared = Recipe.objects.create(owner=self.admin)

        def visible(action="load", **params):
            return {x["id"] for x in self.api(action, **params).json()["rows"]}

        self.assertEqual(visible(), {own.pk, shared.pk})
        self.assertEqual(
            visible("visibility", setting="showOthers", enabled="yes"),
            {own.pk, other.pk, shared.pk},
        )
        self.assertIs(self.client.session["review"], True)
        self.assertEqual(
            visible("visibility", setting="hideOwn", enabled="yes"),
            {other.pk, shared.pk},
        )
        self.assertEqual(self.api("history", id=own.pk).status_code, 404)
        self.assertEqual(
            visible("visibility", setting="showOthers", enabled="no"), {shared.pk}
        )
        self.assertEqual(visible(), {shared.pk})
        self.api("logout")
        self.verify(self.admin)
        self.assertEqual(visible(), {own.pk, shared.pk})
        self.verify(self.other)
        self.assertEqual(
            self.api("visibility", setting="showOthers", enabled="yes").status_code, 403
        )
        self.assertEqual(
            visible("visibility", setting="hideOwn", enabled="yes"), {shared.pk}
        )

    def test_public_wordmark_asset(self):
        client = Client()
        login = client.get("/login/", secure=True)
        self.assertContains(login, "/logo.svg")
        response = client.get("/logo.svg", secure=True)
        self.assertEqual(response["Content-Type"], "image/svg+xml")
        self.assertIn(b"<svg ", b"".join(response.streaming_content))

    def test_amount_forms_and_defaults(self):
        cup = AmountTerm.objects.get(term="cup")
        self.assertEqual(cup.plural, "cups")
        self.assertTrue(cup.translatable)
        self.assertFalse(AmountTerm.objects.filter(term="cups").exists())
        self.assertEqual(AmountTerm.objects.get(term="Packung").plural, "Packungen")
        self.assertFalse(AmountTerm.objects.get(term="g").translatable)
        self.assertEqual(AmountTerm.objects.get(term="g").plural, "")
        self.assertEqual(self.api("amount_term", term="CUPS").status_code, 409)
        self.assertEqual(
            self.api("amount_term", term="scoop", plural="Cup").status_code, 409
        )
        for plural in ("scoop", "a" * 61, "<script>", "spoons?"):
            self.assertEqual(
                self.api("amount_term", term="scoop", plural=plural).status_code, 400
            )
        self.assertEqual(
            self.api(
                "amount_term", term="scoops?", pattern="yes", plural="scoops"
            ).status_code,
            400,
        )
        self.assertEqual(
            self.api(
                "amount_term", term="scoop", plural="scoops", translatable="yes"
            ).status_code,
            200,
        )
        row = AmountTerm.objects.get(term="scoop")
        self.assertTrue(row.translatable)
        self.assertEqual(
            self.api("amount_term", id=row.id, term="scoop", plural="CUPS").status_code,
            409,
        )
        self.assertEqual(
            self.api("amount_term", id=row.id, term="scoop", plural="").status_code, 200
        )
        row.refresh_from_db()
        self.assertFalse(row.translatable)
        self.assertEqual(row.plural, "")

    def test_reloadable_pages_and_login_destinations(self):
        guest = Client()
        for path in (
            "/preferences/",
            "/recipes/",
            "/recipes/5/",
            "/recipes/5/edit/",
            "/recipes/new/",
            "/drafts/",
            "/templates/",
            "/templates/new/",
            "/templates/3/edit/",
            "/search/",
            "/management/",
            "/management/accounts/",
            "/management/languages/",
            "/management/dictionaries/amounts/",
            "/management/dictionaries/ingredients/",
        ):
            with self.subTest(path=path):
                self.assertEqual(guest.get(path, secure=True).status_code, 302)
                response = self.client.get(path, secure=True)
                self.assertContains(response, "id=app")
                self.assertIn("no-store", response["Cache-Control"])
        for path in (
            "/management/nope/",
            "/recipes/0/",
            "/api/nope/",
            "/recipes/1/edit/extra/",
        ):
            self.assertEqual(self.client.get(path, secure=True).status_code, 404)
        reader = User.objects.create_user("reader", pk=3, password="test-login")
        for target, expected in [
            ("/preferences/", "/preferences/"),
            ("//example.org/", "/"),
            ("/api/", "/"),
        ]:
            secret = pyotp.random_base32()
            Preferences.objects.update_or_create(
                user=reader,
                defaults={
                    "secret": cipher.encrypt(secret.encode()).decode(),
                    "last": -1,
                },
            )
            response = Client().post(
                "/login/?next=" + target,
                {
                    "username": "reader",
                    "password": "test-login",
                    "code": pyotp.TOTP(secret).now(),
                },
                secure=True,
            )
            self.assertEqual(response.url, expected)


class InitialAdminTests(TestCase):
    @override_settings(DEPLOYMENT={"profile": "stable"})
    def test_first_admin_and_repeated_setup(self):
        from deploy.admin import bootstrap

        with (
            patch(
                "deploy.admin.Path.read_text",
                return_value='{"username":"cook","profile":"stable","language":"de"}',
            ),
            patch(
                "deploy.admin.getpass.getpass", return_value="lemons from my garden"
            ) as ask,
        ):
            bootstrap()
            bootstrap()
            self.assertEqual(ask.call_count, 2)
            user = User.objects.get()
            self.assertTrue(user.is_superuser)
            self.assertEqual(user.preferences.language, "de")
            self.assertFalse(user.preferences.secret)
