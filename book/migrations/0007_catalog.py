from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("book", "0006_amount_forms")]
    operations = [
        migrations.AddField(
            model_name="format", name="description", field=models.TextField(blank=True)
        ),
        migrations.CreateModel(
            name="CatalogEntry",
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
                ("kind", models.CharField(max_length=8)),
                ("name", models.TextField()),
            ],
            options={
                "constraints": [
                    models.UniqueConstraint(
                        fields=["kind", "name"], name="catalog_unique"
                    )
                ]
            },
        ),
    ]
