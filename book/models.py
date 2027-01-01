import hashlib
import unicodedata
from typing import ClassVar

from django.contrib.auth.models import User
from django.db import models
from django.utils import timezone


class Preferences(models.Model):
    # Empty uses the localized default. Null means deleted.
    to_try_name = models.CharField(max_length=80, blank=True, null=True, default="")
    featured_list = models.CharField(max_length=20, blank=True, default="to-try")
    favorites = models.ManyToManyField("Recipe", blank=True, related_name="+")
    to_try = models.ManyToManyField("Recipe", blank=True, related_name="+")
    user = models.OneToOneField(User, on_delete=models.CASCADE)
    recovery = models.JSONField(default=list)
    temporary_until = models.DateTimeField(null=True)
    secret = models.TextField(blank=True)
    last = models.BigIntegerField(default=-1)
    language = models.CharField(max_length=2, default="en")
    offset = models.IntegerField(default=0)
    overrides = models.JSONField(default=dict)
    review = models.BooleanField(default=False)
    manage_languages = models.BooleanField(default=False)
    manager = models.BooleanField(default=False)


class Format(models.Model):
    created = models.DateTimeField(default=timezone.now, null=True, editable=False)
    edited = models.DateTimeField(default=timezone.now, null=True, editable=False)
    description = models.TextField(blank=True)
    name = models.CharField(max_length=100)
    fields = models.TextField()
    current = models.BooleanField(default=True)


def recipe_key(title):
    normalized = " ".join(unicodedata.normalize("NFC", title).casefold().split())
    return hashlib.sha256(normalized.encode()).hexdigest() if normalized else None


class Recipe(models.Model):
    title_key = models.CharField(max_length=64, unique=True, null=True, editable=False)
    edited = models.DateTimeField(auto_now=True, null=True)

    def save(self, *args, **kwargs):
        fields = kwargs.get("update_fields")
        if fields is None or {"draft", "data"}.intersection(fields):
            self.title_key = (
                None if self.draft else recipe_key(self.data.get("title", ""))
            )
            if fields is not None:
                kwargs["update_fields"] = set(fields) | {"title_key", "edited"}
        return super().save(*args, **kwargs)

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


class RecipeList(models.Model):
    owner = models.ForeignKey(Preferences, on_delete=models.CASCADE)
    name = models.CharField(max_length=80)
    name_key = models.CharField(max_length=64, editable=False)
    recipes = models.ManyToManyField(Recipe, blank=True, related_name="+")

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(
                fields=["owner", "name_key"], name="unique_personal_list"
            )
        ]


class BackupSchedule(models.Model):
    hour = models.PositiveSmallIntegerField(default=3)
