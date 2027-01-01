from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("book", "0013_backup_schedule")]
    operations = [
        migrations.AddField(
            model_name="preferences",
            name="recovery",
            field=models.JSONField(default=list),
        ),
        migrations.AddField(
            model_name="preferences",
            name="temporary_until",
            field=models.DateTimeField(null=True),
        ),
    ]
