from django.db import migrations, models


def defaults(apps, schema_editor):
    language = apps.get_model("book", "Language")
    language.objects.bulk_create(
        [language(code="de", name="Deutsch"), language(code="en", name="English")]
    )


class Migration(migrations.Migration):
    dependencies = [("book", "0002_preferences_language")]
    operations = [
        migrations.AddField(
            model_name="preferences",
            name="manage_languages",
            field=models.BooleanField(default=False),
        ),
        migrations.CreateModel(
            name="Language",
            fields=[
                (
                    "code",
                    models.CharField(primary_key=True, max_length=2, serialize=False),
                ),
                ("name", models.CharField(max_length=80, unique=True)),
            ],
        ),
        migrations.RunPython(defaults, migrations.RunPython.noop),
    ]
