from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("book", "0011_recipe_list")]
    operations = [
        migrations.AddField(
            model_name="preferences",
            name="to_try_name",
            field=models.CharField(max_length=80, blank=True, null=True, default=""),
        ),
        migrations.AddField(
            model_name="preferences",
            name="featured_list",
            field=models.CharField(max_length=20, blank=True, default="to-try"),
        ),
    ]
