import json

from django.test import Client, TestCase, override_settings

from .models import CatalogEntry, Format, Preferences, Recipe, User


@override_settings(ALLOWED_HOSTS=["testserver"])
class CatalogTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user("manager", is_staff=True)
        self.pref = Preferences.objects.create(
            user=self.user, manager=True, secret="ok"
        )
        self.client.force_login(self.user)
        session = self.client.session
        session["verified"] = True
        session.save()
        self.recipe = Recipe.objects.create(
            owner=self.user,
            draft=False,
            data={
                "title": "Pear",
                "category": "Fruit/Pears\nQuick",
                "tags": "Easy",
                "description": "Sweet",
            },
        )

    def api(self, action="catalog", **kw):
        return self.client.post("/api/", {"action": action, **kw}, secure=True)

    def change(self, op, old, choice="keep", kind="category", **kw):
        return self.api(
            op=op,
            old=old,
            kind=kind,
            choices=json.dumps(
                [
                    {
                        "id": self.recipe.pk,
                        "version": self.recipe.version,
                        "choice": choice,
                    }
                ]
            ),
            **kw,
        )

    def test_scopes(self):
        stranger = User.objects.create_user("other")
        Recipe.objects.create(
            owner=stranger,
            private=True,
            draft=False,
            data={"category": "Fruit/Surprise", "tags": "Hidden"},
        )
        self.assertNotIn("Hidden", self.api("load").json()["tagNames"])
        self.assertEqual(self.change("remove", "Fruit").status_code, 409)
        self.pref.manager = False
        self.pref.save()
        self.assertEqual(self.change("detach", "Quick").status_code, 403)
        self.client.force_login(stranger)
        self.assertEqual(
            self.api("load").json()["categories"], ["Fruit", "Fruit/Pears", "Quick"]
        )
        self.assertEqual(self.api(op="add", kind="tags", name="A").status_code, 403)
        self.assertEqual(
            Client(enforce_csrf_checks=True)
            .post("/api/", {"action": "catalog"}, secure=True)
            .status_code,
            403,
        )
        self.client.logout()
        self.assertEqual(self.api().status_code, 302)

    def test_categories(self):
        self.assertEqual(
            self.api(op="add", kind="category", name="Uncategorized").status_code, 400
        )
        self.assertEqual(
            self.api(op="remove", kind="category", old="").status_code, 400
        )
        for old, name in [("", "Desserts"), ("Desserts", "Cake")]:
            self.assertEqual(
                self.api(op="add", kind="category", old=old, name=name).status_code, 200
            )
        self.assertEqual(self.change("assign", "Desserts/Cake").status_code, 200)
        self.assertEqual(self.change("detach", "Quick").status_code, 409)
        self.recipe.refresh_from_db()
        self.assertEqual(self.change("remove", "Desserts").status_code, 200)
        self.assertFalse(CatalogEntry.objects.exists())
        self.recipe.refresh_from_db()
        self.assertEqual(self.recipe.data["category"], "Fruit/Pears\nQuick")
        self.assertEqual(self.change("remove", "Fruit").status_code, 200)
        self.recipe.refresh_from_db()
        self.assertEqual(self.change("detach", "Quick").status_code, 200)
        self.recipe.refresh_from_db()
        self.assertEqual(self.recipe.data["category"], "")
        self.assertEqual(self.change("detach", "", "delete").status_code, 200)
        self.assertFalse(Recipe.objects.exists())

    def test_draft_blocks_delete(self):
        Recipe.objects.create(owner=self.user, parent=self.recipe)
        self.assertEqual(self.change("remove", "Fruit", "delete").status_code, 409)
        self.assertEqual(Recipe.objects.count(), 2)

    def test_tags_and_descriptions(self):
        self.assertEqual(
            self.change("rename", "Easy", kind="tags", name="Fast").status_code, 200
        )
        self.recipe.refresh_from_db()
        self.assertEqual(self.recipe.data["tags"], "Fast")
        self.assertEqual(self.change("remove", "Fast", kind="tags").status_code, 200)
        saved = self.api(
            "save",
            data=json.dumps(
                {"title": "Apple", "tags": "Fresh, fresh", "description": "Crisp"}
            ),
            publish="yes",
            private="no",
        ).json()
        self.assertEqual(saved["data"]["description"], "Crisp")
        self.assertEqual(self.api("load").json()["tagNames"], ["Fresh"])
        fields = [
            {"type": "ingredients", "name": "I", "description": ""},
            {"type": "instructions", "name": "S", "order": 1, "description": ""},
        ]
        self.api("format", name="Quick", description="Short", fields=json.dumps(fields))
        self.assertEqual(Format.objects.get().description, "Short")

    def test_subtree_mixed_decisions_and_conflict(self):
        other = Recipe.objects.create(
            owner=self.user, draft=False, data={"category": "Fruit/Pears"}
        )

        def remove(version):
            return self.api(
                op="remove",
                kind="category",
                old="Fruit",
                choices=json.dumps(
                    [
                        {"id": self.recipe.pk, "version": 0, "choice": "delete"},
                        {"id": other.pk, "version": version, "choice": "keep"},
                    ]
                ),
            )

        self.assertEqual(remove(1).status_code, 409)
        self.assertEqual(Recipe.objects.count(), 2)
        self.assertEqual(remove(0).status_code, 200)
        other.refresh_from_db()
        self.assertEqual(other.data["category"], "")
        self.assertFalse(Recipe.objects.filter(pk=self.recipe.pk).exists())

    def test_merge_and_stale_tag_preview(self):
        self.assertEqual(self.api(op="add", kind="tags", name="Quick").status_code, 200)
        self.assertEqual(self.api(op="add", kind="tags", name="quick").status_code, 409)
        self.assertEqual(
            self.change("rename", "Easy", kind="tags", name="quick").status_code, 200
        )
        self.assertEqual(self.change("remove", "Quick", kind="tags").status_code, 409)
        self.assertEqual(self.api("load").json()["tagNames"], ["Quick"])
