from django.db import migrations, models


def pair_defaults(apps, schema_editor):
    terms = apps.get_model("book", "AmountTerm").objects.using(
        schema_editor.connection.alias
    )
    for singular, plural in (
        ("cup", "cups"),
        ("piece", "pieces"),
        ("pinch", "pinches"),
        ("Prise", "Prisen"),
        ("Zehe", "Zehen"),
        ("Dose", "Dosen"),
        ("Packung", "Packungen"),
        ("Bund", ""),
        ("Stück", ""),
        ("Päckchen", ""),
        ("TL", ""),
        ("EL", ""),
        ("Stk", ""),
        ("tsp", ""),
        ("tbsp", ""),
    ):
        row = terms.filter(term=singular, pattern=False).first()
        if not row:
            continue
        row.translatable = True
        if plural:
            existing = terms.filter(term__iexact=plural).first()
            # Preserve custom expressions and differently capitalized terms.
            if not existing or (not existing.pattern and existing.term == plural):
                if existing:
                    existing.delete()
                row.plural = plural
        row.save(update_fields=["plural", "translatable"])


class Migration(migrations.Migration):
    dependencies = [("book", "0005_ingredient")]
    operations = [
        migrations.AddField(
            model_name="amountterm",
            name="plural",
            field=models.CharField(blank=True, max_length=60),
        ),
        migrations.AddField(
            model_name="amountterm",
            name="translatable",
            field=models.BooleanField(default=False),
        ),
        migrations.RunPython(pair_defaults),
    ]
