from django.db import migrations, models
from django.utils import timezone


class Migration(migrations.Migration):
    dependencies = [("book", "0008_recipe_metadata")]
    # Preserve missing historical dates instead of stamping the upgrade time.
    operations = [
        migrations.AddField(
            model_name="format",
            name=name,
            field=models.DateTimeField(null=True, editable=False),
        )
        for name in ("created", "edited")
    ] + [
        migrations.AlterField(
            model_name="format",
            name=name,
            field=models.DateTimeField(default=timezone.now, null=True, editable=False),
        )
        for name in ("created", "edited")
    ]
