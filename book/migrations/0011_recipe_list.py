from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("book", "0010_personal_lists")]
    operations = [
        migrations.CreateModel(
            name="RecipeList",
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
                ("name", models.CharField(max_length=80)),
                ("name_key", models.CharField(max_length=64, editable=False)),
                (
                    "owner",
                    models.ForeignKey(on_delete=models.CASCADE, to="book.preferences"),
                ),
                (
                    "recipes",
                    models.ManyToManyField(
                        blank=True, related_name="+", to="book.recipe"
                    ),
                ),
            ],
            options={
                "constraints": [
                    models.UniqueConstraint(
                        fields=["owner", "name_key"], name="unique_personal_list"
                    )
                ]
            },
        )
    ]
