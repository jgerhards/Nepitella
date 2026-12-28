from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("book", "0001_initial")]
    operations = [
        migrations.AddField(
            model_name="preferences",
            name="language",
            field=models.CharField(max_length=2, default="en"),
        ),
    ]
