from django.db import migrations, models


def seed(apps, schema_editor):
    term = apps.get_model("book", "AmountTerm")
    units = (
        "mg g kg ml cl dl l oz lb tsp tbsp cup cups piece pieces pinch pinches "
        "TL EL Stück Stk Prise Prisen Zehe Zehen Bund Packung Päckchen Dose Dosen"
    )
    term.objects.bulk_create([term(term=value) for value in units.split()])


class Migration(migrations.Migration):
    dependencies = [("book", "0003_languages")]
    operations = [
        migrations.CreateModel(
            name="AmountTerm",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                ("term", models.CharField(max_length=60, unique=True)),
                ("pattern", models.BooleanField(default=False)),
            ],
        ),
        migrations.RunPython(seed, migrations.RunPython.noop),
    ]
