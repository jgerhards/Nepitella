import tempfile
from pathlib import Path

from django.test import Client, TestCase, override_settings

from .models import AmountTerm, Format, Ingredient, Language, Preferences, Recipe, User


@override_settings(ALLOWED_HOSTS=["testserver"])
class ControlTests(TestCase):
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
            self.assertEqual(result.status_code, 200)
            self.assertFalse(image.exists())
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
