from django.contrib.auth.models import User
from django.db import models


class Preferences(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE)
    secret = models.TextField(blank=True)
    last = models.BigIntegerField(default=-1)
    language = models.CharField(max_length=2, default="en")
    offset = models.IntegerField(default=0)
    overrides = models.JSONField(default=dict)
    review = models.BooleanField(default=False)
    manage_languages = models.BooleanField(default=False)
    manager = models.BooleanField(default=False)


class Format(models.Model):
    description = models.TextField(blank=True)
    name = models.CharField(max_length=100)
    fields = models.TextField()
    current = models.BooleanField(default=True)


class Recipe(models.Model):
    owner = models.ForeignKey(User, on_delete=models.PROTECT)
    private = models.BooleanField(default=False)
    draft = models.BooleanField(default=True)
    data = models.JSONField(default=dict)
    version = models.PositiveIntegerField(default=0)
    created = models.DateField(auto_now_add=True)
    parent = models.ForeignKey("self", null=True, on_delete=models.PROTECT)
    base = models.IntegerField(default=0)
    form = models.ForeignKey(Format, null=True, on_delete=models.PROTECT)
    image = models.ImageField(blank=True, upload_to="photos")


class Revision(models.Model):
    recipe = models.ForeignKey(Recipe, on_delete=models.CASCADE)
    author = models.ForeignKey(User, on_delete=models.PROTECT)
    patch = models.BinaryField()
    created = models.DateTimeField(auto_now_add=True)


class Language(models.Model):
    code = models.CharField(max_length=2, primary_key=True)
    name = models.CharField(max_length=80, unique=True)


class AmountTerm(models.Model):
    plural = models.CharField(max_length=60, blank=True)
    translatable = models.BooleanField(default=False)
    term = models.CharField(max_length=60, unique=True)
    pattern = models.BooleanField(default=False)


class Ingredient(models.Model):
    name = models.CharField(max_length=80)
    unit = models.CharField(max_length=32, blank=True)
    policy = models.CharField(max_length=8, blank=True)
    aliases = models.JSONField(default=list)


class IngredientLabel(models.Model):
    # Canonical names and aliases share one case-insensitive namespace.
    key = models.CharField(primary_key=True, max_length=240)
    ingredient = models.ForeignKey(Ingredient, on_delete=models.CASCADE)


class CatalogEntry(models.Model):
    kind = models.CharField(max_length=8)
    name = models.TextField()

    class Meta:
        constraints = (
            models.UniqueConstraint(fields=["kind", "name"], name="catalog_unique"),
        )
