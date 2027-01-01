import fcntl
import tempfile
from pathlib import Path
from threading import Thread
from unittest.mock import patch

from django.test import Client, TestCase, override_settings

from . import backup_reset
from .models import AmountTerm, Format, Ingredient, Language, Preferences, Recipe, User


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
        session["verified"] = True
        session.save()

    def api(self, action, **values):
        return self.client.post("/api/", dict(action=action, **values), secure=True)

    def test_tls_csrf_and_staff_verification(self):
        self.assertEqual(self.client.get("/").status_code, 301)
        response = self.client.get("/", secure=True)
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
        with patch("book.management_api.Path.is_file", return_value=False):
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
        User.objects.create_user("reader", pk=3, password="test-login")
        for target, expected in [
            ("/preferences/", "/preferences/"),
            ("//example.org/", "/"),
            ("/api/", "/"),
        ]:
            response = Client().post(
                "/login/?next=" + target,
                {"username": "reader", "password": "test-login"},
                secure=True,
            )
            self.assertEqual(response.url, expected)
