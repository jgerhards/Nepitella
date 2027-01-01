import json

from django.test import Client, TestCase, override_settings

from .models import CatalogEntry, Format, Preferences, Recipe, User


@override_settings(ALLOWED_HOSTS=["testserver"])
class CatalogTests(TestCase):
    def verified_login(self, user):
        import time

        self.client.force_login(user)
        session = self.client.session
        session["verified"] = True
        session["fresh"] = int(time.time())
        session.save()

    def setUp(self):
        self.user = User.objects.create_user("manager", is_staff=True)
        self.pref = Preferences.objects.create(
            user=self.user, manager=True, secret="ok"
        )
        self.verified_login(self.user)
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
        self.verified_login(stranger)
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

    def test_move_branch(self):
        for path in ["Fruit", "Fruit/Pears", "Fruit/Empty", "Food"]:
            CatalogEntry.objects.create(kind="category", name=path)
        draft = Recipe.objects.create(
            owner=self.user, parent=self.recipe, data={"category": "Fruit/Pears"}
        )
        self.assertEqual(
            self.change("move", "Fruit", name="Food/Fresh").status_code, 409
        )
        choices = json.dumps(
            [{"id": r.pk, "version": 0, "choice": "keep"} for r in (draft, self.recipe)]
        )
        self.assertEqual(
            self.api(
                op="move",
                kind="category",
                old="Fruit",
                name="Food/Fresh",
                choices=choices,
            ).status_code,
            200,
        )
        draft.refresh_from_db()
        self.recipe.refresh_from_db()
        self.assertEqual(self.recipe.data["category"], "Food/Fresh/Pears\nQuick")
        self.assertEqual(draft.data["category"], "Food/Fresh/Pears")
        self.assertEqual(draft.base, self.recipe.version)
        self.assertEqual(
            self.api("load").json()["categories"],
            ["Food", "Food/Fresh", "Food/Fresh/Empty", "Food/Fresh/Pears", "Quick"],
        )

    def test_move_guards(self):
        for name, status in [
            ("Fruit/Pears/Fruit", 400),
            ("quick", 409),
            ("Uncategorized", 400),
            ("Missing/Fruit", 400),
        ]:
            self.assertEqual(
                self.change("move", "Fruit", name=name).status_code, status
            )
        self.assertEqual(self.change("move", "Fruit", name="Produce").status_code, 200)
        self.recipe.refresh_from_db()
        self.assertEqual(self.recipe.data["category"], "Produce/Pears\nQuick")
        Recipe.objects.create(
            owner=User.objects.create_user("other"),
            private=True,
            data={"category": "Produce"},
        )
        self.assertEqual(self.change("move", "Produce", name="Fruit").status_code, 409)

    def test_title_and_permissions(self):
        self.assertEqual(self.change("title", "", name=" ").status_code, 400)
        self.assertEqual(self.change("title", "", name="Green pear").status_code, 200)
        self.assertEqual(self.change("title", "", name="Stale").status_code, 409)
        self.recipe.refresh_from_db()
        self.assertEqual(self.recipe.data["title"], "Green pear")
        self.assertEqual(self.recipe.revision_set.count(), 1)
        self.pref.manager = False
        self.pref.save()
        for op in ("title", "move"):
            self.assertEqual(self.change(op, "Fruit", name="Other").status_code, 403)

    def save_doc(self, title, publish="yes", **fields):
        return self.api(
            "save",
            publish=publish,
            private="no",
            data=json.dumps({"title": title}),
            **fields,
        )

    def test_title_conflicts_and_drafts(self):
        for name in ("pear", "  PEAR "):
            self.assertEqual(self.save_doc(name).status_code, 409)
        self.assertEqual(self.save_doc("Green   Pear").status_code, 200)
        self.assertEqual(self.save_doc("green pear").status_code, 409)
        self.assertEqual(self.change("title", "", name=" GREEN pear ").status_code, 409)
        self.assertEqual(self.save_doc("Pear", "no").status_code, 200)
        self.assertEqual(self.save_doc("", "no").status_code, 200)
        draft = self.save_doc("Pear", "no", id=self.recipe.pk, version=0).json()
        self.assertEqual(
            self.save_doc(
                "green pear", id=draft["id"], version=draft["version"]
            ).status_code,
            409,
        )
        self.assertEqual(
            self.save_doc("Pear", id=draft["id"], version=draft["version"]).status_code,
            200,
        )
        self.assertEqual(self.save_doc("Straße").status_code, 200)
        self.assertEqual(self.save_doc("STRASSE").status_code, 409)

    def test_copy_is_independent_and_keeps_retired_format_and_photo(self):
        fmt = Format.objects.create(name="Old", fields="[]", current=False)
        self.recipe.form = fmt
        self.recipe.image = "photos/example.jpg"
        self.recipe.save()
        copy = self.save_doc(
            "New", copyFrom=self.recipe.pk, copyVersion=0, form=fmt.pk
        ).json()
        self.assertNotEqual(copy["id"], self.recipe.pk)
        self.assertTrue(copy["image"])
        self.assertEqual(copy["form"], fmt.pk)
        self.assertTrue(copy["edited"])
        self.assertIsNone(Recipe.objects.get(pk=copy["id"]).parent_id)
        self.recipe.refresh_from_db()
        self.assertEqual(self.recipe.version, 0)
        self.assertEqual(self.recipe.data["title"], "Pear")
        self.assertEqual(
            self.save_doc("Newer", copyFrom=self.recipe.pk, copyVersion=1).status_code,
            409,
        )
        self.assertEqual(
            self.save_doc(
                "Overwrite", copyFrom=self.recipe.pk, copyVersion=0, id=copy["id"]
            ).status_code,
            400,
        )

    def test_copy_scope_and_edit_time(self):
        other = User.objects.create_user("elsewhere")
        private = Recipe.objects.create(
            owner=other, draft=False, private=True, data={"title": "Hidden"}
        )
        self.assertEqual(
            self.save_doc("Another", copyFrom=private.pk, copyVersion=0).status_code,
            404,
        )
        self.assertEqual(self.save_doc("hidden").status_code, 409)
        before = self.recipe.edited
        self.assertEqual(self.change("title", "", name="Changed").status_code, 200)
        self.recipe.refresh_from_db()
        self.assertGreater(self.recipe.edited, before)
        self.assertEqual(
            self.api("load").json()["rows"][0]["edited"], self.recipe.edited.isoformat()
        )
        self.verified_login(other)
        self.assertEqual(
            self.save_doc("Denied", copyFrom=self.recipe.pk, copyVersion=1).status_code,
            403,
        )

    def test_metadata_backfill_uses_history_and_rejects_duplicate_imports(self):
        from importlib import import_module

        from django.apps import apps
        from django.db import connection

        from .models import Revision

        populate = import_module("book.migrations.0008_recipe_metadata").populate
        rev = Revision.objects.create(recipe=self.recipe, author=self.user, patch=b"")
        Recipe.objects.filter(pk=self.recipe.pk).update(title_key=None, edited=None)
        with connection.schema_editor(atomic=False) as editor:
            populate(apps, editor)
            self.recipe.refresh_from_db()
            self.assertEqual(self.recipe.edited, rev.created)
            self.assertIsNotNone(self.recipe.title_key)
            duplicate = Recipe.objects.create(owner=self.user, data={"title": "PEAR"})
            Recipe.objects.filter(pk=duplicate.pk).update(draft=False)
            with self.assertRaisesRegex(RuntimeError, "duplicate"):
                populate(apps, editor)

    def test_move_assignment_is_atomic_and_preserves_other_paths(self):
        for name in ["Fruit", "Fruit/Pears", "New", "Quick"]:
            CatalogEntry.objects.create(kind="category", name=name)
        other = Recipe.objects.create(
            owner=self.user, draft=False, data={"category": "Quick"}
        )
        choices = json.dumps(
            [{"id": r.pk, "version": 0, "choice": "keep"} for r in (self.recipe, other)]
        )
        self.assertEqual(
            self.api(
                kind="category",
                op="assign",
                old="New",
                source="Fruit/Pears",
                choices=choices,
            ).status_code,
            409,
        )
        self.recipe.refresh_from_db()
        self.assertEqual(self.recipe.version, 0)
        self.assertEqual(self.change("assign", "New", source="New").status_code, 400)
        self.assertEqual(
            self.change("assign", "New", source="Fruit/Pears").status_code, 200
        )
        self.recipe.refresh_from_db()
        self.assertEqual(self.recipe.data["category"], "Quick\nNew")
        self.assertEqual(self.recipe.revision_set.count(), 1)
        self.assertEqual(self.change("assign", "Quick", source="New").status_code, 200)
        self.recipe.refresh_from_db()
        self.assertEqual(self.recipe.data["category"], "Quick")
        self.pref.manager = False
        self.pref.save()
        self.assertEqual(self.change("assign", "New", source="Quick").status_code, 403)

    def test_template_dates_across_versions(self):
        fields = json.dumps(
            [
                {"type": "ingredients", "name": "Food", "description": ""},
                {
                    "type": "instructions",
                    "name": "Steps",
                    "order": 1,
                    "description": "",
                },
            ]
        )
        first = Format.objects.get(
            pk=self.api("format", name="A", fields=fields).json()["id"]
        )
        second = Format.objects.get(
            pk=self.api("format", name="B", fields=fields, id=first.pk).json()["id"]
        )
        self.assertEqual(first.created, second.created)
        self.assertGreater(second.edited, first.edited)

    def test_category_initials(self):
        for name in ("baking", "3 meals", "!special"):
            self.assertEqual(
                self.api(kind="category", op="add", name=name).status_code, 200
            )
        self.assertEqual(
            self.api(
                kind="category", op="add", old="Baking", name="sourdough"
            ).status_code,
            200,
        )
        self.assertEqual(
            self.api(
                kind="category", op="move", old="Baking", name="bread"
            ).status_code,
            200,
        )
        self.assertSetEqual(
            set(CatalogEntry.objects.values_list("name", flat=True)),
            {"Bread", "Bread/Sourdough", "3 meals", "!special"},
        )
