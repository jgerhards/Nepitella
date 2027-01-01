"""Shared folder paths and tags, plus entries derived only from visible documents."""

import json
import zlib

import jsonpatch
from django.db import connection, transaction
from django.http import HttpResponse, JsonResponse

from .models import CatalogEntry, Recipe, Revision, recipe_key


def title_taken(title, row):
    # Both callers hold the catalog write lock, including across private recipes.
    return (
        Recipe.objects.filter(title_key=recipe_key(title)).exclude(pk=row.pk).exists()
    )


def duplicate_title():
    return HttpResponse(
        "This recipe name is unavailable. Choose another name.", status=409
    )


def lock_catalog():
    with connection.cursor() as cursor:
        cursor.execute("LOCK TABLE book_catalogentry IN SHARE ROW EXCLUSIVE MODE")


def values(data, kind):
    separator = "," if kind == "tags" else "\n"
    return [v.strip() for v in data.get(kind, "").split(separator) if v.strip()]


def parents(path):
    parts = path.split("/")
    return ["/".join(parts[:i]) for i in range(1, len(parts) + 1)]


def catalog(rows, staff):
    # Automatically learned terms inherit the visibility of their source recipes.
    folders = set()
    tags = {}
    for data in rows.values_list("data", flat=True):
        for path in values(data, "category"):
            folders.update(parents(path))
        if staff:
            for tag in values(data, "tags"):
                tags.setdefault(tag.casefold(), tag)
    for entry in CatalogEntry.objects.all():
        if entry.kind == "tags" and staff:
            tags[entry.name.casefold()] = entry.name
        elif entry.kind == "category" and staff:
            folders.update(parents(entry.name))
    return {
        "categories": sorted(folders, key=str.casefold),
        "tagNames": sorted(tags.values(), key=str.casefold),
    }


def join_names(names, kind):
    unique = {}
    for name in names:
        if name:
            unique.setdefault(name.casefold() if kind == "tags" else name, name)
    return (", " if kind == "tags" else "\n").join(unique.values())


def normalize_recipe(data, rows):
    if not (data.get("tags") or data.get("category")):
        return True
    known = catalog(rows, True)
    if not set(values(data, "category")).issubset(known["categories"]):
        return False
    labels = {v.casefold(): v for v in known["tagNames"]}
    tags = values(data, "tags")
    if any(len(v) > 80 or not v.isprintable() for v in tags):
        return False
    if tags:
        data["tags"] = join_names([labels.get(v.casefold(), v) for v in tags], "tags")
    return True


def inside(value, path):
    return value == path or value.startswith(path + "/")


def update(row, kind, names, user):
    data = {**row.data, kind: join_names(names, kind)}
    if data == row.data:
        return
    if not row.draft:
        patch = jsonpatch.make_patch(data, row.data).to_string()
        Revision.objects.create(
            recipe=row, author=user, patch=zlib.compress(patch.encode())
        )
    row.data = data
    row.version += 1
    row.save(update_fields=["data", "version"])


def relocate(old, target, entries, shared):
    parent, _, label = target.rpartition("/")
    if (
        not old
        or old not in entries
        or (parent and parent not in entries)
        or inside(parent, old)
        or target.startswith("/")
        or not label
        or label.strip() != label
        or not label.isprintable()
        or len(label) > 80
        or label.casefold() in ("uncategorized", "ohne kategorie")
    ):
        return HttpResponse(
            "Choose a valid name and a parent outside this category.", status=400
        )
    if target == old:
        return HttpResponse("Choose a different name or parent.", status=400)
    branch = [path for path in entries if inside(path, old)]
    if any(
        len(target + path[len(old) :]) > 450
        or (target + path[len(old) :]).count("/") >= 12
        for path in branch
    ):
        return HttpResponse(
            "This would exceed the folder depth or path limit.", status=400
        )
    all_paths = catalog(Recipe.objects.all(), True)["categories"]
    if any(path.casefold() == target.casefold() and path != old for path in all_paths):
        return HttpResponse("A category with this name already exists.", status=409)
    changed = list(shared.filter(name=old) | shared.filter(name__startswith=old + "/"))
    for entry in changed:
        entry.name = target + entry.name[len(old) :]
        entry.save(update_fields=["name"])
    return None


def edit_catalog(request, rows):
    lock_catalog()
    post = request.POST
    op = post.get("op")
    kind = post.get("kind")
    old = post.get("old", "")
    name = post.get("name", "").strip()
    bad = HttpResponse("Invalid catalog change.", status=400)
    conflict = HttpResponse(
        "The selection changed or includes inaccessible recipes. Refresh and retry.",
        status=409,
    )
    if kind not in ("category", "tags"):
        return bad
    tag = kind == "tags"
    if not tag and op in ("add", "move"):
        prefix, separator, label = name.rpartition("/")
        name = prefix + separator + label[:1].upper() + label[1:]
    known = catalog(rows, True)
    entries = known["tagNames" if tag else "categories"]
    shared = CatalogEntry.objects.filter(kind=kind)
    ok = JsonResponse({"ok": True})
    if op in ("add", "rename"):
        if (
            not name
            or not name.isprintable()
            or len(name) > 80
            or ("," if tag else "/") in name
        ):
            return bad
        if not tag:
            if name.casefold() in ("uncategorized", "ohne kategorie"):
                return bad
            if old and old not in entries:
                return conflict
            if old:
                name = old + "/" + name
            if len(name) > 450 or name.count("/") >= 12:
                return bad
        existing = next((v for v in entries if v.casefold() == name.casefold()), None)
        if op == "add":
            if existing:
                return conflict
            shared.create(kind=kind, name=name)
            return ok
        if not tag:
            return bad
        if existing and existing != old:
            name = existing
    elif op not in ("remove", "assign", "detach", "move", "title"):
        return bad
    if (tag and op not in ("rename", "remove")) or (
        op not in ("detach", "title") and old not in entries
    ):
        return bad
    try:
        choices = json.loads(post.get("choices", "[]"))
        if (
            not isinstance(choices, list)
            or len(choices) > 500
            or not all(
                isinstance(item, dict)
                and type(item.get("id")) is int
                and 0 < item["id"] < 2**63
                and type(item.get("version")) is int
                and 0 <= item["version"] < 2**31
                and item.get("choice") in ("keep", "delete")
                for item in choices
            )
        ):
            return bad
        selected = {item["id"]: item for item in choices}
    except ValueError:
        return bad
    if (
        op == "detach"
        and not old
        and any(item["choice"] != "delete" for item in choices)
    ):
        return bad
    if len(choices) != len(selected) or (op in ("assign", "detach") and not selected):
        return bad
    if op == "title":
        if len(selected) != 1 or not name or not name.isprintable() or len(name) > 300:
            return bad
        pk, item = next(iter(selected.items()))
        row = (
            rows.select_for_update()
            .filter(pk=pk, draft=False, version=item["version"])
            .first()
        )
        if not row:
            return conflict
        if title_taken(name, row):
            return duplicate_title()
        update(row, "title", [name], request.user)
        return ok
    source = post.get("source")
    if source is not None and (
        op != "assign" or not source or source == old or source not in entries
    ):
        return bad
    visible = set(rows.values_list("pk", flat=True))
    affected = []
    for row in Recipe.objects.select_for_update().order_by("pk"):
        names = values(row.data, kind)
        if op in ("assign", "detach"):
            if row.pk not in selected:
                continue
            if (
                row.draft
                or (source is not None and source not in names)
                or (op == "detach" and not (old in names or (not old and not names)))
            ):
                return conflict
        elif tag:
            if old.casefold() not in [v.casefold() for v in names]:
                continue
        elif not any(inside(v, old) for v in names):
            continue
        if row.pk not in visible:
            return conflict
        affected.append(row)
    expected = {
        row.pk: row.version for row in affected if tag or op == "move" or not row.draft
    }
    if expected != {key: item["version"] for key, item in selected.items()}:
        return conflict
    if op == "move":
        error = relocate(old, name, entries, shared)
        if error is not None:
            return error
    # Keep an in-sync working copy publishable after the same metadata edit.
    previous = {row.pk: row.version for row in affected if not row.draft}
    for row in affected:
        names = values(row.data, kind)
        if tag:
            names = [
                (name if op == "rename" else "")
                if v.casefold() == old.casefold()
                else v
                for v in names
            ]
        elif op == "move":
            names = [
                name + path[len(old) :] if inside(path, old) else path for path in names
            ]
        elif op == "assign":
            if source is not None:
                names = [path for path in names if path != source]
            names.append(old)
        elif selected.get(row.pk, {}).get("choice") == "delete":
            # Never cascade through an unseen working copy.
            if Recipe.objects.filter(parent=row).exists():
                transaction.set_rollback(True)
                return HttpResponse(
                    "Resolve working drafts before deleting this recipe.", status=409
                )
            row.delete()
            continue
        elif op == "detach":
            names = [v for v in names if v != old]
        else:
            names = [v for v in names if not inside(v, old)]
        update(row, kind, names, request.user)
        if (
            row.draft
            and row.parent_id in previous
            and row.base == previous[row.parent_id]
        ):
            row.base += 1
            row.save(update_fields=["base"])
    if op in ("remove", "rename"):
        shared.filter(name=old).delete()
        if not tag:
            shared.filter(name__startswith=old + "/").delete()
        elif op == "rename":
            shared.get_or_create(kind=kind, name=name)
    return ok
