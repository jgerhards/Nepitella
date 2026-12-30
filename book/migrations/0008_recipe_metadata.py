import hashlib
import unicodedata

from django.db import migrations, models


def populate(apps, schema_editor):
    db = schema_editor.connection.alias
    recipes = apps.get_model("book", "Recipe").objects.using(db)
    revisions = apps.get_model("book", "Revision").objects.using(db)
    for row in recipes.filter(draft=False).iterator():
        title = " ".join(
            unicodedata.normalize("NFC", row.data.get("title", "")).casefold().split()
        )
        key = hashlib.sha256(title.encode()).hexdigest() if title else None
        if key and recipes.filter(title_key=key).exists():
            raise RuntimeError(
                "Rename duplicate published recipe titles before migrating."
            )
        latest = (
            revisions.filter(recipe_id=row.pk)
            .order_by("-created")
            .values_list("created", flat=True)
            .first()
        )
        recipes.filter(pk=row.pk).update(title_key=key, edited=latest)


class Migration(migrations.Migration):
    dependencies = [("book", "0007_catalog")]
    operations = [
        migrations.AddField(
            model_name="recipe",
            name="title_key",
            field=models.CharField(
                max_length=64, null=True, unique=True, editable=False
            ),
        ),
        migrations.AddField(
            model_name="recipe", name="edited", field=models.DateTimeField(null=True)
        ),
        migrations.RunPython(populate, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="recipe",
            name="edited",
            field=models.DateTimeField(auto_now=True, null=True),
        ),
    ]
