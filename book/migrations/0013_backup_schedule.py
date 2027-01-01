from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("book", "0012_dashboard")]
    operations = [
        migrations.CreateModel(
            name="BackupSchedule",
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
                ("hour", models.PositiveSmallIntegerField(default=3)),
            ],
        ),
    ]
