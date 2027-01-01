from pathlib import Path

from django.conf import settings
from django.db import IntegrityError, transaction
from django.http import HttpResponse, JsonResponse
from django.shortcuts import get_object_or_404

from .models import (
    Ingredient,
    IngredientLabel,
)


def ingredients():
    return list(Ingredient.objects.order_by("name").values())


def edit_ingredient(request):
    data = request.POST
    row = Ingredient()
    if data.get("id"):
        if not data["id"].isascii() or not data["id"].isdigit() or len(data["id"]) > 18:
            return HttpResponse("Invalid ingredient.", status=400)
        row = get_object_or_404(Ingredient.objects.select_for_update(), pk=data["id"])
    if data.get("remove") == "yes":
        if not row.pk:
            return HttpResponse("Invalid ingredient.", status=400)
        row.delete()
    else:
        row.name = data.get("name", "").strip()
        row.aliases = [
            x.strip() for x in data.get("aliases", "").split(",") if x.strip()
        ]
        row.unit = data.get("unit", "").strip()
        row.policy = data.get("policy", "")
        labels = [row.name, *row.aliases]
        if (
            len(labels) > 21
            or any(
                not 1 <= len(x) <= 80 or not x.isprintable() or "," in x for x in labels
            )
            or len(row.unit) > 32
            or (row.unit and not row.unit.isprintable())
            or row.policy not in ("", "whole", "exact", "up", "fixed")
        ):
            return HttpResponse("Invalid ingredient.", status=400)
        try:
            with transaction.atomic():
                row.save()
                IngredientLabel.objects.filter(ingredient=row).delete()
                IngredientLabel.objects.bulk_create(
                    [IngredientLabel(key=x.casefold(), ingredient=row) for x in labels]
                )
        except IntegrityError:
            return HttpResponse("Ingredient name or alias already in use.", status=409)
    return JsonResponse({"ingredients": ingredients()})


def can_reset(request):
    user = request.user
    return bool(
        settings.DEMO_RESET
        and Path(__file__).with_name("demo_reset.py").is_file()
        and user.pk == 1
        and user.is_staff
        and user.is_superuser
        and request.session.get("verified")
    )
