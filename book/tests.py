import json, pyotp
from django.test import TestCase, override_settings
from .models import User, Recipe
from .views import cipher


@override_settings(ALLOWED_HOSTS=["testserver"])
class AccessTests(TestCase):
    def setUp(self):
        self.author = User.objects.create_user(
            "writer", password="TemporaryPassword", is_staff=True
        )
        self.reader = User.objects.create_user("reader")

    def api(self, action, **kw):
        return self.client.post("/api/", dict(action=action, **kw), secure=True)

    def test_permissions(self):
        Recipe.objects.create(owner=self.author, private=True, draft=False)
        Recipe.objects.create(owner=self.author, draft=True)
        Recipe.objects.create(
            owner=self.author, draft=False, data={"editorial": "hidden", "title": "x"}
        )
        self.client.force_login(self.reader)
        self.assertEqual(
            [x["data"] for x in self.api("load").json()["rows"]], [{"title": "x"}]
        )
        self.assertEqual(self.api("save").status_code, 403)
        self.assertEqual(self.api("review").status_code, 403)

    def test_enrollment_and_save(self):
        auth = dict(username="writer", password="TemporaryPassword")
        self.client.post("/login/", auth, secure=True)
        secret = cipher.decrypt(
            self.client.session["setup_" + str(self.author.pk)].encode()
        ).decode()
        self.assertEqual(
            self.client.post(
                "/login/", dict(auth, code=pyotp.TOTP(secret).now()), secure=True
            ).status_code,
            302,
        )
        self.assertEqual(self.client.get("/", secure=True).status_code, 200)
        args = dict(data=json.dumps({"title": "test"}), private="no", publish="no")
        row = self.api("save", **args).json()
        args.update(id=row["id"], version=row["version"], publish="yes")
        self.assertFalse(self.api("save", **args).json()["draft"])
        self.assertEqual(self.api("save", **args).status_code, 409)
        args.update(version=2, publish="no")
        draft = self.api("save", **args).json()
        self.assertNotEqual(row["id"], draft["id"])
        args.update(
            id=draft["id"],
            version=1,
            publish="yes",
            data=json.dumps({"title": "updated"}),
        )
        self.assertEqual(self.api("save", **args).json()["id"], row["id"])
        self.assertEqual(
            self.api("history", id=row["id"]).json()["versions"][0]["title"], "test"
        )
