import secrets
import time
from pathlib import Path

from django.conf import settings
from django.contrib.sessions.models import Session
from django.core.exceptions import PermissionDenied
from django.db import transaction
from django.http import HttpResponse, JsonResponse

from . import backup_reset
from .models import (
    AmountTerm,
    CatalogEntry,
    Format,
    Ingredient,
    Language,
    Preferences,
    Recipe,
    RecipeList,
    User,
)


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


def reset_demo(request):
    if not can_reset(request):
        raise PermissionDenied
    stage = request.POST.get("stage")
    prior = request.session.pop("reset_challenge", {})
    if stage != "first" and (
        stage not in ("second", "finish")
        or prior.get("next") != stage
        or prior.get("until", 0) < time.time()
        or request.POST.get("token") != prior.get("token")
    ):
        return HttpResponse("Reset expired. Start again.", status=400)
    if stage != "finish":
        token = secrets.token_urlsafe(32)
        request.session["reset_challenge"] = {
            "next": "second" if stage == "first" else "finish",
            "until": time.time() + 120,
            "token": token,
        }
        return JsonResponse({"token": token})
    if request.POST.get("confirmation") != "reset":
        return HttpResponse("Type reset to confirm.", status=400)

    try:
        channel = backup_reset.prepare(backup_reset.SOCKET)
    except OSError:
        return HttpResponse(
            "Backup service unavailable or busy. Nothing was reset.", status=409
        )
    try:
        result = clear_demo(request)
        transaction.on_commit(lambda: backup_reset.finish(channel, result))
        return result
    except Exception:
        channel.close()
        raise


def clear_demo(request):
    # Snapshot only application uploads. The TLS key shares the media volume.
    files = []
    for folder in ("photos", "inline"):
        root = Path(settings.MEDIA_ROOT) / folder
        if not root.is_symlink():
            files.extend(p for p in root.glob("*.jpg") if p.is_file())
    RecipeList.objects.all().delete()
    Recipe.objects.update(parent=None)
    Recipe.objects.all().delete()
    CatalogEntry.objects.all().delete()
    Format.objects.all().delete()
    Ingredient.objects.all().delete()
    AmountTerm.objects.all().delete()
    Language.objects.exclude(pk__in=["en", "de"]).delete()
    User.objects.exclude(pk=request.user.pk).delete()
    Preferences.objects.filter(user=request.user).update(
        language="en",
        to_try_name="",
        featured_list="to-try",
        offset=0,
        overrides={},
        manager=False,
        manage_languages=False,
        review=False,
    )
    Session.objects.exclude(session_key=request.session.session_key).delete()
    request.session.pop("uploads", None)
    request.session.pop("review", None)
    request.session.pop("hide_own", None)
    request.session.cycle_key()
    for path in files:
        transaction.on_commit(
            lambda path=path: path.unlink(missing_ok=True), robust=True
        )
    result = JsonResponse({"ok": True})
    result.delete_cookie("language")
    return result
