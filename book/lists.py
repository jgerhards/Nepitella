import re

from django.db.models import Prefetch
from django.http import HttpResponse, JsonResponse
from django.shortcuts import get_object_or_404

from .models import Preferences, RecipeList, recipe_key


def list_data(pref, rows):
    visible = rows.filter(draft=False)
    names = {}
    lists = {
        key: list(manager.filter(pk__in=visible).values_list("pk", flat=True))
        for key, manager in (("favorites", pref.favorites), ("to-try", pref.to_try))
    }
    custom = pref.recipelist_set.order_by("name").prefetch_related(
        Prefetch("recipes", queryset=visible.only("pk"), to_attr="available")
    )
    for item in custom:
        key = f"list-{item.pk}"
        names[key] = item.name
        lists[key] = [row.pk for row in item.available]
    return {"lists": lists, "listNames": names}


def edit_lists(data, pref, rows):
    # Serialize name checks and edits per account inside the API transaction.
    pref = Preferences.objects.select_for_update().get(pk=pref.pk)
    operation = data["action"]
    key = data.get("list", "")
    item = None
    manager = {"favorites": pref.favorites, "to-try": pref.to_try}.get(key)
    invalid = HttpResponse("Invalid list selection.", status=400)
    if operation != "create_list":
        if re.fullmatch(r"list-[1-9][0-9]{0,14}", key):
            item = get_object_or_404(pref.recipelist_set, pk=int(key[5:]))
            manager = item.recipes
        if manager is None or (
            not item and operation not in ("membership", "copy_list")
        ):
            return invalid
    visible = rows.filter(draft=False)
    if operation == "membership":
        enabled = data.get("enabled")
        pk = data.get("id", "")
        if enabled not in ("yes", "no") or not re.fullmatch(r"[1-9][0-9]{0,14}", pk):
            return invalid
        recipe = get_object_or_404(visible.select_for_update(), pk=int(pk))
        if enabled == "yes":
            manager.add(recipe)
        else:
            manager.remove(recipe)
        return JsonResponse({"ok": True})
    if operation == "delete_list":
        item.delete()
    else:
        name = " ".join(data.get("name", "").split())
        if not name or len(name) > 80 or not name.isprintable():
            return HttpResponse("Enter a list name of up to 80 characters.", status=400)
        normalized = recipe_key(name)
        other = pref.recipelist_set.filter(name_key=normalized)
        if operation == "rename_list":
            other = other.exclude(pk=item.pk)
        if (
            name.casefold() in {"favorites", "to try", "favoriten", "ausprobieren"}
            or other.exists()
        ):
            return HttpResponse("This list name is already in use.", status=409)
        if operation != "rename_list":
            item = RecipeList(owner=pref)
        item.name = name
        item.name_key = normalized
        item.save()
        if operation == "copy_list":
            item.recipes.set(
                manager.filter(pk__in=visible).values_list("pk", flat=True)
            )
    return JsonResponse(list_data(pref, rows))
