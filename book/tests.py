import json

import pyotp
from django.test import Client, TestCase, override_settings

from .models import Recipe, User
from .views import cipher


@override_settings(ALLOWED_HOSTS=["testserver"])
class AccessTests(TestCase):
    def verified_login(self, user):
        import time

        self.client.force_login(user)
        session = self.client.session
        session["verified"] = True
        session["fresh"] = int(time.time())
        session.save()

    def setUp(self):
        self.author = User.objects.create_user(
            "writer", password="TemporaryPassword", is_staff=True
        )
        self.reader = User.objects.create_user("reader")

    def api(self, action, **kw):
        return self.client.post("/api/", dict(action=action, **kw), secure=True)

    def test_display_name(self):
        self.author.is_staff = False
        self.author.save()
        Recipe.objects.create(owner=self.author, draft=False)
        self.verified_login(self.author)
        self.assertEqual(self.api("load").json()["rows"][0]["author"], "")
        self.assertEqual(self.api("timer", displayName=" Alex ").status_code, 200)
        self.assertEqual(self.api("timer", displayName="x" * 81).status_code, 400)
        self.assertEqual(self.api("load").json()["displayName"], "Alex")
        self.verified_login(self.reader)
        self.assertEqual(self.api("timer", displayName="Sam").status_code, 200)
        data = self.api("load").json()
        self.assertEqual(data["displayName"], "Sam")
        self.assertEqual(data["rows"][0]["author"], "Alex")
        self.assertEqual(self.api("timer", displayName="").status_code, 200)
        self.assertEqual(self.api("load").json()["displayName"], "")

    def test_personal_lists(self):
        recipe = Recipe.objects.create(owner=self.author, draft=False)
        draft = Recipe.objects.create(owner=self.author)
        data = {"list": "favorites", "id": recipe.pk, "enabled": "yes"}
        self.assertEqual(self.api("membership", **data).status_code, 302)
        self.verified_login(self.reader)
        client = Client(enforce_csrf_checks=True)
        client.force_login(self.reader)
        self.assertEqual(
            client.post(
                "/api/", {"action": "membership", **data}, secure=True
            ).status_code,
            403,
        )
        for key in ("favorites", "to-try"):
            self.assertEqual(
                self.client.get(f"/lists/{key}/", secure=True).status_code, 200
            )
            for _ in range(2):
                self.assertEqual(
                    self.api("membership", **(data | {"list": key})).status_code, 200
                )
        both = {"favorites": [recipe.pk], "to-try": [recipe.pk]}
        self.assertEqual(self.api("load").json()["lists"], both)
        for change in ({"list": "other"}, {"id": "-1"}, {"enabled": "maybe"}):
            self.assertEqual(self.api("membership", **(data | change)).status_code, 400)
        self.assertEqual(
            self.api("membership", **(data | {"id": draft.pk})).status_code, 404
        )
        self.api("membership", **(data | {"enabled": "no"}))
        self.assertEqual(self.api("load").json()["lists"], both | {"favorites": []})
        empty = {"favorites": [], "to-try": []}
        self.verified_login(User.objects.create_user("other_reader"))
        self.assertEqual(self.api("load").json()["lists"], empty)
        recipe.private = True
        recipe.save()
        self.verified_login(self.reader)
        self.assertEqual(self.api("load").json()["lists"], empty)
        self.assertEqual(self.api("membership", **data).status_code, 404)
        recipe.delete()
        self.assertFalse(self.reader.preferences.to_try.exists())

    def test_custom_lists(self):
        self.verified_login(self.reader)
        recipe = Recipe.objects.create(owner=self.author, draft=False)
        self.api("membership", list="favorites", enabled="yes", id=recipe.pk)
        result = self.api("copy_list", list="favorites", name=" Week   night ").json()
        key = next(iter(result["listNames"]))
        self.assertEqual(result["listNames"][key], "Week night")
        self.assertEqual(result["lists"][key], [recipe.pk])
        for name in ["week NIGHT", "Favorites", "To try", "Favoriten", "Ausprobieren"]:
            self.assertEqual(self.api("create_list", name=name).status_code, 409)
        for name in [" ", "x" * 81]:
            self.assertEqual(self.api("create_list", name=name).status_code, 400)
        for action in ["delete_list", "rename_list"]:
            self.assertEqual(
                self.api(action, list="favorites", name="New").status_code, 400
            )
        self.assertEqual(self.api("create_list", name="x" * 80).status_code, 200)
        self.assertEqual(
            self.api("rename_list", list=key, name="x" * 80).status_code, 409
        )
        result = self.api("rename_list", list=key, name="Dinner").json()
        self.assertEqual(result["listNames"][key], "Dinner")
        self.assertEqual(
            self.client.get(f"/lists/{key}/", secure=True).status_code, 200
        )
        self.assertEqual(
            self.client.get("/lists/manage/", secure=True).status_code, 200
        )
        self.verified_login(User.objects.create_user("other"))
        self.assertEqual(self.api("load").json()["listNames"], {})
        self.assertEqual(self.api("create_list", name="Dinner").status_code, 200)
        for action in ["rename_list", "delete_list", "copy_list", "membership"]:
            self.assertEqual(
                self.api(
                    action, list=key, name="Other", id=recipe.pk, enabled="yes"
                ).status_code,
                404,
            )
        self.verified_login(self.reader)
        copied = self.api("copy_list", list=key, name="Copy").json()
        clone = next(k for k, n in copied["listNames"].items() if n == "Copy")
        self.api("membership", list=key, enabled="no", id=recipe.pk)
        self.assertEqual(self.api("load").json()["lists"][key], [])
        self.assertEqual(self.api("load").json()["lists"][clone], [recipe.pk])
        recipe.private = True
        recipe.save()
        result = self.api("copy_list", list=clone, name="Hidden").json()
        self.assertFalse(any(result["lists"].values()))
        self.assertEqual(
            self.api("membership", list=key, enabled="yes", id=recipe.pk).status_code,
            404,
        )
        recipe.private = False
        recipe.save()
        data = self.api("delete_list", list=clone).json()
        self.assertNotIn(clone, data["lists"])
        self.assertEqual(data["lists"]["favorites"], [recipe.pk])
        self.assertFalse(any(v for k, v in data["lists"].items() if k != "favorites"))

    def test_featured_list_lifecycle(self):
        self.verified_login(self.reader)
        recipe = Recipe.objects.create(owner=self.author, draft=False)
        self.api("membership", list="to-try", id=recipe.pk, enabled="yes")
        self.assertEqual(self.api("load").json()["featuredList"], "to-try")
        result = self.api("rename_list", list="to-try", name="Next").json()
        self.assertEqual(result["lists"]["to-try"], [recipe.pk])
        self.assertEqual(result["listNames"]["to-try"], "Next")
        self.assertEqual(self.api("create_list", name="next").status_code, 409)
        result = self.api("create_list", name="Dinner").json()
        key = next(k for k in result["listNames"] if k != "to-try")
        self.assertEqual(
            self.api("rename_list", list="to-try", name="Dinner").status_code, 409
        )
        self.assertEqual(self.api("timer", featuredList=key).status_code, 200)
        self.assertEqual(self.api("load").json()["featuredList"], key)
        self.verified_login(User.objects.create_user("other"))
        self.assertEqual(self.api("timer", featuredList=key).status_code, 400)
        self.assertEqual(self.api("load").json()["featuredList"], "to-try")
        self.verified_login(self.reader)
        self.assertEqual(
            self.api("delete_list", list=key).json()["featuredList"], "to-try"
        )
        self.api("delete_list", list="to-try")
        data = self.api("load").json()
        self.assertNotIn("to-try", data["lists"])
        self.assertEqual(data["featuredList"], "")
        self.assertEqual(self.api("timer", featuredList="to-try").status_code, 400)
        self.assertEqual(
            self.api(
                "membership", list="to-try", id=recipe.pk, enabled="yes"
            ).status_code,
            400,
        )
        self.assertEqual(self.api("create_list", name="To try").status_code, 200)
        self.assertTrue(Recipe.objects.filter(pk=recipe.pk).exists())

    def test_permissions(self):
        Recipe.objects.create(owner=self.author, private=True, draft=False)
        Recipe.objects.create(owner=self.author, draft=True)
        Recipe.objects.create(
            owner=self.author, draft=False, data={"editorial": "hidden", "title": "x"}
        )
        self.verified_login(self.reader)
        self.assertEqual(
            [x["data"] for x in self.api("load").json()["rows"]], [{"title": "x"}]
        )
        self.assertEqual(self.api("save").status_code, 403)
        self.assertEqual(self.api("history", id=1).status_code, 403)
        self.assertEqual(self.api("review").status_code, 403)

    def test_enrollment_and_save(self):
        auth = {"username": "writer", "password": "TemporaryPassword"}
        self.client.post("/login/", auth, secure=True)
        secret = cipher.decrypt(
            self.client.session["setup_" + str(self.author.pk)].encode()
        ).decode()
        self.assertEqual(
            self.client.post(
                "/login/", dict(auth, code=pyotp.TOTP(secret).now()), secure=True
            ).status_code,
            200,
        )
        self.assertEqual(self.client.get("/", secure=True).status_code, 200)
        args = {"data": json.dumps({"title": "test"}), "private": "no", "publish": "no"}
        row = self.api("save", **args).json()
        args.update(id=row["id"], version=row["version"], publish="yes")
        self.assertFalse(self.api("save", **args).json()["draft"])
        self.assertEqual(self.api("save", **args).status_code, 409)
        args.update(version=2, publish="no")
        draft = self.api("save", **args).json()
        self.assertNotEqual(row["id"], draft["id"])
        self.assertEqual(
            self.api("history", id=draft["id"]).json()["versions"][0]["title"], "test"
        )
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

    @override_settings(
        STORAGES={"default": {"BACKEND": "django.core.files.storage.InMemoryStorage"}}
    )
    def test_templates_and_clipboard_permissions(self):
        import io

        from PIL import Image

        from .models import Format, Preferences

        self.verified_login(self.author)
        Preferences.objects.create(user=self.author, secret="enrolled")
        session = self.client.session
        session["verified"] = True
        session.save()
        fields = json.dumps(
            [
                {"name": "Dough", "type": "ingredients", "description": ""},
                {
                    "name": "Method",
                    "type": "instructions",
                    "order": 1,
                    "description": "Steps",
                },
                {"name": "Photo", "type": "images", "description": ""},
            ]
        )
        rows = json.loads(fields)
        for invalid in [
            rows[1:],
            rows * 2,
            rows[:1],
            rows + [rows[1]],
            [rows[0], dict(rows[1], order=0)],
            [rows[0], dict(rows[1], type="list")],
        ]:
            self.assertEqual(
                self.api(
                    "format", name="Invalid", fields=json.dumps(invalid)
                ).status_code,
                400,
            )
        first = self.api("format", name="Baking", fields=fields).json()["id"]
        second = self.api("format", id=first, name="Baking", fields=fields).json()["id"]
        self.assertFalse(Format.objects.get(pk=first).current)
        buf = io.BytesIO()
        Image.new("RGB", (20, 20)).save(buf, "PNG")
        buf.seek(0)
        token = self.api("paste", image=buf).json()["token"]
        path = f"/inline/{token}/"
        self.assertEqual(self.client.get(path, secure=True).status_code, 200)
        doc = {"title": "Test", "editorial": f"![photo]({token})"}
        row = self.api(
            "save", form=second, data=json.dumps(doc), private="no", publish="yes"
        ).json()
        self.assertEqual(row["form"], second)
        self.verified_login(self.reader)
        self.assertEqual(self.client.get(path, secure=True).status_code, 403)
        Recipe.objects.filter(pk=row["id"]).update(data={"comments": doc["editorial"]})
        self.assertEqual(self.client.get(path, secure=True).status_code, 200)

    def test_password_only_and_expired_setup(self):
        from django.test import Client

        user = User.objects.create_user(
            "plain-reader", password="summer lemon cheesecake"
        )
        self.verified_login(user)
        other = Client()
        other.force_login(user)
        auth = {"current": "summer lemon cheesecake"}
        start = self.api("begin_authenticator", **auth)
        session = self.client.session
        key = "enroll_" + str(user.pk)
        session[key] = [session[key][0], 0]
        session.save()
        self.assertEqual(
            self.api(
                "confirm_authenticator",
                code=pyotp.TOTP(start.json()["manual"]).now(),
                **auth,
            ).status_code,
            400,
        )
        phrase = "plum bread soup"
        self.assertEqual(
            self.api(
                "change_password", new=phrase, confirm="different", **auth
            ).status_code,
            400,
        )
        self.assertEqual(
            self.api("change_password", new=phrase, confirm=phrase, **auth).status_code,
            200,
        )
        self.assertEqual(other.get("/", secure=True).status_code, 302)
        self.assertFalse(self.api("load").json()["hasAuthenticator"])
        user.refresh_from_db()
        self.assertTrue(user.check_password(phrase))

    def test_security_settings(self):
        from django.core.cache import cache
        from django.test import Client

        from .models import Preferences

        cache.clear()
        self.addCleanup(cache.clear)
        user = User.objects.create_user(
            "security-reader", password="summer lemon cheesecake"
        )
        self.verified_login(user)
        other = Client()
        other.force_login(user)

        def change(value, code=""):
            return self.api(
                "change_password",
                current="summer lemon cheesecake",
                new=value,
                confirm=value,
                code=code,
            )

        self.assertEqual(change("peach rye").status_code, 400)
        self.assertEqual(
            self.api("begin_authenticator", current="wrong").status_code, 400
        )
        start = self.api("begin_authenticator", current="summer lemon cheesecake")
        self.assertIn("no-store", start["Cache-Control"])
        secret = start.json()["manual"]
        self.assertFalse(Preferences.objects.get(user=user).secret)
        code = pyotp.TOTP(secret).now()
        self.assertEqual(
            self.api(
                "confirm_authenticator",
                current="summer lemon cheesecake",
                code="invalid",
            ).status_code,
            400,
        )
        self.assertEqual(
            self.api(
                "confirm_authenticator", current="summer lemon cheesecake", code=code
            ).status_code,
            200,
        )
        self.assertEqual(other.get("/", secure=True).status_code, 302)
        self.assertTrue(self.api("load").json()["hasAuthenticator"])
        self.assertEqual(change("peach rye", code).status_code, 400)
        Preferences.objects.filter(user=user).update(last=0)
        self.assertEqual(change("password", code).status_code, 400)
        self.assertEqual(change("peach rye", pyotp.TOTP(secret).now()).status_code, 200)
        user.refresh_from_db()
        self.assertTrue(user.check_password("peach rye"))
        self.assertEqual(self.api("load").status_code, 200)
        self.assertEqual(
            self.api("begin_authenticator", current="peach rye").status_code, 403
        )

    def test_temporary_password(self):
        from .models import Preferences

        self.verified_login(self.author)
        Preferences.objects.create(user=self.author, secret="enrolled", manager=True)
        session = self.client.session
        session["verified"] = True
        session.save()
        values = {
            "username": "guest",
            "active": "yes",
            "role": "visitor",
            "manager": "no",
            "review": "no",
        }
        self.assertEqual(self.api("account", password="", **values).status_code, 400)
        self.assertEqual(
            self.api("account", password="short", **values).status_code, 400
        )
        self.assertEqual(
            self.api("account", password="citrus almond pastry", **values).status_code,
            200,
        )
        self.assertTrue(
            User.objects.get(username="guest").check_password("citrus almond pastry")
        )

    def test_language(self):
        self.verified_login(self.reader)
        self.api("timer", offset=10, overrides="{}")
        self.api("language", language="de")
        self.assertEqual(self.api("load").json()["offset"], 10)
        self.assertEqual(self.api("language", language="xx").status_code, 400)
        self.api("timer", offset=5, overrides="{}")
        self.assertEqual(self.api("load").json()["language"], "de")
        self.assertContains(self.client.get("/", secure=True), 'lang="de"')

    def test_delete_draft(self):
        from .models import Preferences

        published = Recipe.objects.create(owner=self.author, draft=False)
        draft = Recipe.objects.create(owner=self.author, parent=published, version=2)
        hidden = Recipe.objects.create(owner=self.reader, private=True)
        self.verified_login(self.reader)
        self.assertEqual(
            self.api("delete_draft", id=draft.pk, version=2).status_code, 403
        )
        self.verified_login(self.author)
        Preferences.objects.create(user=self.author, secret="enrolled")
        session = self.client.session
        session["verified"] = True
        session.save()
        for row in [published, hidden]:
            self.assertEqual(
                self.api("delete_draft", id=row.pk, version=row.version).status_code,
                404,
            )
        self.assertEqual(
            self.api("delete_draft", id=draft.pk, version=1).status_code, 409
        )
        self.assertEqual(
            self.api("delete_draft", id=draft.pk, version=2).status_code, 200
        )
        self.assertFalse(Recipe.objects.filter(pk=draft.pk).exists())
        self.assertTrue(Recipe.objects.filter(pk=published.pk).exists())

    def test_manage_languages_and_templates(self):
        from .models import Format, Preferences

        self.verified_login(self.author)
        prefs = Preferences.objects.create(user=self.author, secret="enrolled")
        session = self.client.session
        session["verified"] = True
        session.save()
        self.assertEqual(
            self.api("add_language", name="Italiano", code="it").status_code, 403
        )
        prefs.manage_languages = True
        prefs.save()
        self.assertEqual(
            self.api("add_language", name="Italiano", code="it").status_code, 200
        )
        self.assertEqual(
            self.api("add_language", name="Italiano", code="it").status_code, 409
        )
        self.assertEqual(self.api("language", language="it").status_code, 200)
        template = Format.objects.create(name="A", fields="[]")
        row = Recipe.objects.create(owner=self.author, form=template)
        self.assertEqual(self.api("delete_template", id=template.pk).status_code, 200)
        row.refresh_from_db()
        self.assertFalse(row.form.current)
        self.verified_login(self.reader)
        self.assertEqual(self.api("delete_template", id=template.pk).status_code, 403)

    def test_account_timers(self):
        recipe = Recipe.objects.create(owner=self.author, draft=False)
        self.verified_login(self.reader)
        self.api("timer", offset=-10, expiry="remove")
        args = {"recipe": recipe.id, "step": 0, "slot": 0, "seconds": 510}
        first = self.api("start_timer", **args).json()["running"][0]
        self.assertEqual(first["seconds"], 500)
        self.assertFalse(first["keep"])
        args.update(slot=1, seconds=5400, offset="2", expiry="keep")
        second = self.api("start_timer", **args).json()["running"][1]
        self.assertEqual(second["seconds"], 5402)
        self.assertTrue(second["keep"])
        self.verified_login(User.objects.create_user("other"))
        self.assertEqual(self.api("stop_timer", id=first["id"]).json()["running"], [])
        self.verified_login(self.reader)
        self.assertEqual(self.api("load").json()["running"], [first, second])
        from unittest.mock import patch

        with patch(
            "book.views.time", **{"time.return_value": second["started"] / 1000 + 5500}
        ):
            self.assertEqual(self.api("load").json()["running"], [second])
            self.assertEqual(
                self.api("stop_timer", id=second["id"]).json()["running"], []
            )
        self.assertEqual(
            self.api("start_timer", **dict(args, seconds=0)).status_code, 400
        )

    def test_dictionary(self):
        from .models import Preferences

        Preferences.objects.create(user=self.author, secret="enrolled", manager=True)
        self.verified_login(self.reader)
        self.assertEqual(self.api("amount_term", term="test").status_code, 403)
        self.verified_login(self.author)
        session = self.client.session
        session["verified"] = True
        session.save()
        for bad in ["(a+)+", "a????????", "a|", "*"]:
            self.assertEqual(
                self.api("amount_term", term=bad, pattern="yes").status_code, 400
            )
        terms = self.api("amount_term", term="scoops?|spoons?", pattern="yes").json()[
            "terms"
        ]
        self.assertTrue(any(t["term"] == "Stück" for t in terms))
        key = next(t["id"] for t in terms if t["term"] == "scoops?|spoons?")
        self.assertFalse(
            any(t["id"] == key for t in self.api("amount_term", id=key).json()["terms"])
        )
