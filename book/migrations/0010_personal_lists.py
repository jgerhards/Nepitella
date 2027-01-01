from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("book", "0009_format_dates")]
    operations = [
        migrations.AddField(
            model_name="preferences",
            name=name,
            field=models.ManyToManyField(
                blank=True, related_name="+", to="book.recipe"
            ),
        )
        for name in ("favorites", "to_try")
    ]
