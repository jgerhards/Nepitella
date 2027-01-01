import base64
import hashlib
import io
import json
import re
import time
import uuid
import zlib
from pathlib import Path

import jsonpatch
import pyotp
import qrcode
from cryptography.fernet import Fernet
from django.conf import settings
from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.contrib.auth.decorators import login_required
from django.contrib.auth.password_validation import CommonPasswordValidator
from django.core.cache import cache
from django.core.exceptions import PermissionDenied, ValidationError
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.db import connection, transaction
from django.db.models import Q
from django.http import FileResponse, HttpResponse, JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import path, re_path
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_POST
from PIL import Image

from .catalog import (
    catalog,
    duplicate_title,
    edit_catalog,
    lock_catalog,
    normalize_recipe,
    title_taken,
)
from .lists import edit_lists, list_data, valid_feature
from .management_api import can_reset, edit_ingredient, ingredients
from .models import (
    AmountTerm,
    BackupSchedule,
    Format,
    Language,
    Preferences,
    Recipe,
    Revision,
    User,
)

cipher = Fernet(
    base64.urlsafe_b64encode(hashlib.sha256(settings.SECRET_KEY.encode()).digest())
)


common_passwords = CommonPasswordValidator()


def acceptable(value, mfa):
    if (
        not (8 if mfa else 15) <= len(value) <= 256
        or not value.strip()
        or "\x00" in value
    ):
        return False
    try:
        common_passwords.validate(value)
    except ValidationError:
        return False
    return True


def attempt_key(name):
    digest = hashlib.sha256(name.encode()).digest()
    # Serialize counter updates across both workers for this account.
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT pg_advisory_xact_lock(%s)",
            [int.from_bytes(digest[:8], signed=True)],
        )
    return "login-" + digest.hex()


@never_cache
def security(r, action):
    key = attempt_key(r.user.username)
    if cache.get(key, 0) >= 8:
        return HttpResponse("Try again in five minutes", status=429)
    user = User.objects.select_for_update().get(pk=r.user.pk)
    pref = Preferences.objects.select_for_update().get(user=user)
    current = r.POST.get("current", "")

    def failed():
        cache.set(key, cache.get(key, 0) + 1, 300)
        return HttpResponse("Check your password and use a fresh code.", status=400)

    if (
        not user.is_active
        or user.password != r.user.password
        or not user.check_password(current)
    ):
        return failed()
    now = int(time.time())
    slot = "enroll_" + str(user.pk)
    if action == "begin_authenticator" and not pref.secret:
        secret = pyotp.random_base32()
        r.session[slot] = [cipher.encrypt(secret.encode()).decode(), now + 300]
        buf = io.BytesIO()
        qrcode.make(
            pyotp.TOTP(secret).provisioning_uri(user.username, issuer_name="Nepitella")
        ).save(buf, format="PNG")
        return JsonResponse(
            {"qr": base64.b64encode(buf.getvalue()).decode(), "manual": secret}
        )
    if action == "change_password":
        value = r.POST.get("new", "")
        if (
            value != r.POST.get("confirm")
            or value == current
            or not acceptable(value, bool(pref.secret))
        ):
            return HttpResponse(
                "Choose a different, uncommon password and confirm it.", status=400
            )
        encrypted = pref.secret
    elif action == "confirm_authenticator" and not pref.secret:
        encrypted, expiry = r.session.get(slot, ("", 0))
        if now >= expiry:
            return HttpResponse("Setup expired. Start again.", status=400)
        # Re-salt the password to invalidate other sessions after enrollment.
        value = current
    else:
        raise PermissionDenied
    if encrypted:
        code = r.POST.get("code", "")
        tick = now // 30
        if (
            not re.fullmatch(r"[0-9]{6}", code)
            or tick <= pref.last
            or not pyotp.TOTP(cipher.decrypt(encrypted.encode()).decode()).verify(
                code, for_time=now
            )
        ):
            return failed()
        pref.secret = encrypted
        pref.last = tick
        pref.save(update_fields=["secret", "last"])
        r.session["verified"] = True
    user.set_password(value)
    user.save(update_fields=["password"])
    r.session.pop(slot, None)
    update_session_auth_hash(r, user)
    cache.delete(key)
    return JsonResponse({"ok": True})


@never_cache
@transaction.atomic
def signin(r):
    context = {"german": r.COOKIES.get("language") == "de"}
    if r.method == "POST":
        name = r.POST.get("username", "")
        name = User.normalize_username(name)
        key = attempt_key(name)
        if cache.get(key, 0) >= 8:
            return HttpResponse("Try again in five minutes", status=429)
        user = authenticate(r, username=name, password=r.POST.get("password", ""))
        if user:
            pref, _ = Preferences.objects.select_for_update().get_or_create(user=user)
            if user.is_staff or pref.secret:
                if pref.secret:
                    secret = cipher.decrypt(pref.secret.encode()).decode()
                else:
                    secret = cipher.decrypt(
                        r.session.setdefault(
                            "setup_" + str(user.pk),
                            cipher.encrypt(pyotp.random_base32().encode()).decode(),
                        ).encode()
                    ).decode()
                    buf = io.BytesIO()
                    qrcode.make(
                        pyotp.TOTP(secret).provisioning_uri(
                            name, issuer_name="Nepitella"
                        )
                    ).save(buf, format="PNG")
                    context["qr"] = base64.b64encode(buf.getvalue()).decode()
                tick = int(time.time() / 30)
                if tick <= pref.last or not pyotp.TOTP(secret).verify(
                    r.POST.get("code", ""), for_time=tick * 30
                ):
                    cache.set(key, cache.get(key, 0) + 1, 300)
                    return render(
                        r,
                        "login.html",
                        dict(
                            context,
                            name=name,
                            error="Enter a fresh authenticator code and repeat your password.",
                        ),
                    )
                pref.secret = cipher.encrypt(secret.encode()).decode()
                pref.last = tick
                pref.save()
                r.session.pop("setup_" + str(user.pk), None)
            cache.delete(key)
            login(r, user)
            r.session["verified"] = bool(pref.secret)
            target = r.GET.get("next", "")
            return redirect(target if re.fullmatch(PAGE_PATH, target) else "/")
        cache.set(key, cache.get(key, 0) + 1, 300)
        context["error"] = "Sign-in failed"
    return render(r, "login.html", context)


def accessible(request, pref):
    user = request.user
    rows = Recipe.objects.all()
    if user.is_staff and not pref.secret:
        raise PermissionDenied
    if not user.is_staff:
        return rows.filter(draft=False, private=False)
    if request.session.get("hide_own"):
        rows = rows.exclude(private=True, owner=user)
    if (pref.review or user.is_superuser) and request.session.get("review") is True:
        return rows
    return rows.filter(Q(private=False) | Q(owner=user))


def serialize(row, user):
    data = row.data.copy()
    if not user.is_staff:
        data.pop("editorial", None)
    return {
        "data": data,
        "id": row.pk,
        "version": row.version,
        "private": row.private,
        "draft": row.draft,
        "owner": row.owner_id,
        "author": row.owner.first_name,
        "date": row.created.isoformat(),
        "edited": row.edited.isoformat() if row.edited else None,
        "form": row.form_id,
        "image": bool(row.image),
    }


@login_required
@never_cache
def home(r):
    pref, _ = Preferences.objects.get_or_create(user=r.user)
    return render(r, "home.html", {"language": pref.language})


@login_required
@never_cache
def photo(r, pk):
    pref, _ = Preferences.objects.get_or_create(user=r.user)
    row = get_object_or_404(accessible(r, pref), pk=pk)
    if r.user.is_staff and not r.session.get("verified"):
        raise PermissionDenied
    if not row.image:
        raise PermissionDenied
    return FileResponse(row.image.open(), content_type="image/jpeg")


def picture(upload):
    if upload.size > 8000000:
        raise ValueError
    with Image.open(upload, formats=["JPEG", "PNG", "WEBP"]) as img:
        if img.width * img.height > 20000000:
            raise ValueError
        img.thumbnail((1800, 1800))
        buf = io.BytesIO()
        img.convert("RGB").save(buf, "JPEG", quality=88)
        return ContentFile(buf.getvalue(), name="photo.jpg")


@login_required
@never_cache
def inline_photo(r, token):
    if r.user.is_staff and not r.session.get("verified"):
        raise PermissionDenied
    marker = f"![photo]({token})"
    if not r.user.is_staff or str(token) not in r.session.get("uploads", []):
        pref, _ = Preferences.objects.get_or_create(user=r.user)
        rows = accessible(r, pref)
        if not any(
            marker in value
            for row in rows.filter(data__icontains=str(token))
            for key, value in row.data.items()
            if key != "editorial" or r.user.is_staff
        ):
            raise PermissionDenied
    try:
        return FileResponse(
            default_storage.open(f"inline/{token}.jpg"), content_type="image/jpeg"
        )
    except FileNotFoundError:
        raise PermissionDenied


def timer_state(pref):
    # Keep old recipe-step adjustment keys alongside namespaced timer metadata.
    now = int(time.time() * 1000)
    meta = pref.overrides.get("_timers", {})
    running = [
        t
        for t in meta.get("running", [])
        if t["keep"] or t["started"] + t["seconds"] * 1000 > now
    ]
    return {
        "running": running,
        "now": now,
        "overrides": pref.overrides | {"_timers": {**meta, "running": running}},
    }


def update_timers(request, action, rows):
    pref = Preferences.objects.select_for_update().get(user=request.user)
    snapshot = timer_state(pref)
    overrides = snapshot["overrides"]
    meta = overrides["_timers"]
    running = meta["running"]
    data = request.POST
    try:
        adjustment = data.get("offset", "").strip()
        offset = int(adjustment or 0)
        if abs(offset) > 86400:
            raise ValueError
        mode = data.get("expiry", "default")
        if mode not in ("default", "keep", "remove"):
            raise ValueError
        if action == "timer":
            if "featuredList" in data:
                if not valid_feature(pref, data["featuredList"]):
                    return HttpResponse("Invalid list selection.", status=400)
                pref.featured_list = data["featuredList"]
            if "displayName" in data:
                name = data["displayName"].strip()
                if len(name) > 80 or not name.isprintable():
                    return HttpResponse("Invalid display name.", status=400)
                request.user.first_name = name
                request.user.save(update_fields=["first_name"])
            pref.offset = offset
            if mode != "default":
                meta["expiry"] = mode
        elif action == "stop_timer":
            meta["running"] = [t for t in running if t["id"] != data["id"]]
        else:
            recipe, step, slot, seconds = (
                int(data[k]) for k in ("recipe", "step", "slot", "seconds")
            )
            if not (
                0 < recipe < 2**63
                and 0 <= step < 100000
                and 0 <= slot < 10000
                and 0 < seconds <= 3600000000
            ):
                raise ValueError
            get_object_or_404(rows, pk=recipe)
            if len(running) >= 100:
                return HttpResponse("Stop a timer before starting another.", status=400)
            key = f"{recipe}-{step}" + (f"-{slot}" if slot else "")
            if adjustment:
                overrides[key] = offset
            else:
                overrides.pop(key, None)
            modes = meta.setdefault("modes", {})
            if mode == "default":
                modes.pop(key, None)
            else:
                modes[key] = mode
            running.append(
                {
                    "id": uuid.uuid4().hex,
                    "recipe": recipe,
                    "step": step,
                    "slot": slot,
                    "started": int(time.time() * 1000),
                    "seconds": max(1, seconds + overrides.get(key, pref.offset)),
                    "keep": modes.get(key, meta.get("expiry", "keep")) == "keep",
                }
            )
    except (ValueError, KeyError):
        return HttpResponse(
            "Check timer duration and adjustment (±86400 seconds).", status=400
        )
    pref.overrides = overrides
    pref.save(update_fields=["overrides", "offset", "featured_list"])
    return JsonResponse(timer_state(pref))


@login_required
@require_POST
@transaction.atomic
def api(r):
    user = r.user
    pref, _ = Preferences.objects.get_or_create(user=user)
    if user.is_staff and not r.session.get("verified"):
        raise PermissionDenied
    action = r.POST["action"]
    if action in ("begin_authenticator", "confirm_authenticator", "change_password"):
        return security(r, action)
    manage_languages = user.is_superuser or (user.is_staff and pref.manage_languages)
    manager = user.is_superuser or (user.is_staff and pref.manager)
    review = user.is_superuser or (user.is_staff and pref.review)
    if action == "visibility":
        setting = r.POST.get("setting")
        if not user.is_staff or setting not in ("hideOwn", "showOthers"):
            raise PermissionDenied
        if r.POST.get("enabled") not in ("yes", "no"):
            return HttpResponse("Invalid visibility preference.", status=400)
        enabled = r.POST["enabled"] == "yes"
        if setting == "showOthers":
            if not review:
                raise PermissionDenied
            r.session["review"] = enabled
        else:
            r.session["hide_own"] = enabled
        # A previous editor session must not bypass private photo visibility.
        r.session.pop("uploads", None)
    rows = accessible(r, pref)
    ok = JsonResponse({"ok": True})
    if action == "logout":
        logout(r)
        return ok
    if action in (
        "membership",
        "create_list",
        "copy_list",
        "rename_list",
        "delete_list",
    ):
        return edit_lists(r.POST, pref, rows)
    if action in ("load", "visibility"):
        return JsonResponse(
            {
                **catalog(rows, user.is_staff),
                **list_data(pref, rows),
                "terms": list(AmountTerm.objects.order_by("term").values()),
                "uid": user.pk,
                "hasAuthenticator": bool(pref.secret),
                "displayName": user.first_name,
                "ingredients": ingredients(),
                "canReset": can_reset(r),
                "backupHour": (
                    BackupSchedule.objects.get_or_create(pk=1)[0].hour
                    if user.is_staff and user.is_superuser
                    else None
                ),
                "staff": user.is_staff,
                "manager": manager,
                "manageLanguages": manage_languages,
                "languages": list(
                    Language.objects.order_by("name").values("code", "name")
                ),
                "review": review,
                "showOthers": review and r.session.get("review") is True,
                "hideOwn": bool(r.session.get("hide_own")),
                "language": pref.language,
                "offset": pref.offset,
                **timer_state(pref),
                "rows": [
                    serialize(x, user)
                    for x in rows.select_related("owner").order_by("-id")
                ],
                "formats": list(Format.objects.values()) if user.is_staff else [],
                "accounts": list(
                    User.objects.values(
                        "id",
                        "username",
                        "is_staff",
                        "is_active",
                        "is_superuser",
                        "preferences__review",
                        "preferences__manager",
                        "preferences__manage_languages",
                    )
                )
                if manager
                else [],
            }
        )
    if action in ("timer", "start_timer", "stop_timer"):
        return update_timers(r, action, rows)
    if action == "language":
        changed = []
        if "language" in r.POST:
            changed.append("language")
            if not Language.objects.filter(pk=r.POST.get("language")).exists():
                return HttpResponse("Unknown language", status=400)
            pref.language = r.POST["language"]
            ok.set_cookie(
                "language", pref.language, max_age=31536000, secure=True, samesite="Lax"
            )
        pref.save(update_fields=changed)
        return ok
    if not user.is_staff:
        raise PermissionDenied
    if action == "backup_schedule":
        if not user.is_superuser:
            raise PermissionDenied
        hour = r.POST.get("hour")
        if hour not in {str(n) for n in range(24)}:
            return HttpResponse("Invalid backup hour.", status=400)
        BackupSchedule.objects.update_or_create(pk=1, defaults={"hour": int(hour)})
        return ok
    if action == "demo_reset":
        if not can_reset(r):
            raise PermissionDenied
        from .demo_reset import reset_demo

        return reset_demo(r)
    if action == "catalog":
        if not manager:
            raise PermissionDenied
        return edit_catalog(r, rows)
    if action == "ingredient":
        if not manager:
            raise PermissionDenied
        return edit_ingredient(r)
    if action == "amount_term":
        if not manager:
            raise PermissionDenied
        # Serialize writes across the shared singular/plural namespace.
        with connection.cursor() as cursor:
            cursor.execute("LOCK TABLE book_amountterm IN SHARE ROW EXCLUSIVE MODE")
        key = r.POST.get("id", "")
        if key and not re.fullmatch(r"[1-9][0-9]{0,17}", key):
            return HttpResponse("Invalid amount term.", status=400)
        row = get_object_or_404(AmountTerm, pk=key) if key else AmountTerm()
        if key and "term" not in r.POST:
            row.delete()
        else:
            term = r.POST.get("term", "").strip()
            plural = r.POST.get("plural", "").strip()
            pattern = r.POST.get("pattern") == "yes"
            translatable = r.POST.get("translatable") == "yes"
            if plural and (
                len(plural) > 60
                or plural.casefold() == term.casefold()
                or not re.fullmatch(r"[^\W\d_]+(?:[ -][^\W\d_]+)*\.?", plural)
            ):
                return HttpResponse(
                    "Enter a distinct plural or leave it blank.", status=400
                )
            if pattern and (plural or translatable):
                return HttpResponse(
                    "Patterns cannot have plurals or translations.", status=400
                )
            # Limit regex complexity before patterns reach any browser.
            parts = term.split("|") if pattern else [term]
            if (
                not 1 <= len(term) <= 60
                or term.count("?") > 6
                or any(
                    not re.fullmatch(
                        r"(?:[^\W\d_]\??|[ -])+"
                        if pattern
                        else r"[^\W\d_]+(?:[ -][^\W\d_]+)*\.?",
                        part,
                    )
                    or not re.search(r"[^\W\d_](?!\?)", part)
                    for part in parts
                )
            ):
                return HttpResponse("Enter a valid unit or simple pattern.", status=400)
            labels = {v.casefold() for v in (term, plural) if v}
            if any(
                label.casefold() in labels
                for pair in AmountTerm.objects.exclude(pk=row.pk).values_list(
                    "term", "plural"
                )
                for label in pair
            ):
                return HttpResponse("This term already exists.", status=409)
            row.term, row.plural, row.pattern, row.translatable = (
                term,
                plural,
                pattern,
                translatable,
            )
            row.save()
        return JsonResponse(
            {"terms": list(AmountTerm.objects.order_by("term").values())}
        )
    if action == "account" and manager:
        if r.POST.get("id"):
            account = get_object_or_404(User, pk=r.POST["id"], is_superuser=False)
            if account == user:
                raise PermissionDenied
        else:
            if not r.POST.get("password", "").strip() or not r.POST["username"].strip():
                return HttpResponse(
                    "Enter a username and a temporary password.", status=400
                )
            if not acceptable(r.POST["password"], False):
                return HttpResponse(
                    "Use an uncommon temporary password of 15 to 256 characters.",
                    status=400,
                )
            if User.objects.filter(username=r.POST["username"]).exists():
                return HttpResponse("Name taken", status=409)
            account = User.objects.create_user(
                r.POST["username"], password=r.POST["password"]
            )
        account.is_staff = r.POST["role"] == "maintainer"
        account.is_active = r.POST["active"] == "yes"
        account.save()
        Preferences.objects.update_or_create(
            user=account,
            defaults={
                "manage_languages": account.is_staff
                and r.POST.get("manageLanguages") == "yes",
                "manager": account.is_staff and r.POST["manager"] == "yes",
                "review": account.is_staff and r.POST["review"] == "yes",
            },
        )
        return ok
    if action == "add_language" and manage_languages:
        code = r.POST.get("code", "").strip().lower()
        name = r.POST.get("name", "").strip()
        if (
            len(code) != 2
            or not code.isascii()
            or not code.isalpha()
            or not name
            or len(name) > 80
        ):
            return HttpResponse(
                "Enter a language name and a two-letter code.", status=400
            )
        if Language.objects.filter(Q(code=code) | Q(name__iexact=name)).exists():
            return HttpResponse("Language already exists.", status=409)
        Language.objects.create(code=code, name=name)
        return ok
    if action == "delete_template":
        template = get_object_or_404(
            Format.objects.select_for_update(), pk=r.POST["id"], current=True
        )
        template.current = False
        template.save(update_fields=["current"])
        return ok
    if action == "paste":
        try:
            photo_file = picture(r.FILES["image"])
        except (KeyError, ValueError, OSError, Image.DecompressionBombError):
            return HttpResponse(
                "Use a JPEG, PNG or WebP under 8 MB and 20 megapixels.", status=400
            )
        token = str(uuid.uuid4())
        default_storage.save(f"inline/{token}.jpg", photo_file)
        r.session["uploads"] = (r.session.get("uploads", []) + [token])[-100:]
        return JsonResponse({"token": token})
    if action == "format":
        name = r.POST.get("name", "").strip()
        try:
            fields = json.loads(r.POST["fields"])
            if (
                not name
                or len(name) > 100
                or not isinstance(fields, list)
                or not fields
                or not all(
                    isinstance(f, dict)
                    and isinstance(f.get("name"), str)
                    and f["name"].strip()
                    and f.get("type")
                    in (
                        "text",
                        "list",
                        "instructions",
                        "bullets",
                        "images",
                        "ingredients",
                    )
                    and isinstance(f.get("description"), str)
                    and isinstance(f.get("prompt", ""), str)
                    for f in fields
                )
            ):
                raise ValueError
            if sum(f["type"] == "ingredients" for f in fields) != 1:
                return HttpResponse("Add exactly one ingredients field.", status=400)
            ranks = [f.get("order") for f in fields if f["type"] == "instructions"]
            if (
                not ranks
                or any(
                    type(rank) is not int or not 1 <= rank <= 9007199254740991
                    for rank in ranks
                )
                or len(set(ranks)) != len(ranks)
            ):
                return HttpResponse(
                    "Add instructions with unique positive cooking order numbers.",
                    status=400,
                )
        except (ValueError, KeyError):
            return HttpResponse(
                "Enter a template name and at least one named field.", status=400
            )
        previous = r.POST.get("id")
        if previous:
            old = get_object_or_404(
                Format.objects.select_for_update(), pk=previous, current=True
            )
            old.current = False
            old.save(update_fields=["current"])
        if Format.objects.filter(current=True, name__iexact=name).exists():
            transaction.set_rollback(True)
            return HttpResponse(
                "Choose the existing template to edit it or enter another name.",
                status=409,
            )
        saved = Format.objects.create(
            name=name,
            **({"created": old.created} if previous else {}),
            fields=json.dumps(fields),
            description=r.POST.get("description", "").strip(),
        )
        return JsonResponse({"id": saved.pk})
    if action == "delete_draft":
        draft = get_object_or_404(rows.select_for_update(), pk=r.POST["id"], draft=True)
        if str(draft.version) != r.POST.get("version"):
            return HttpResponse(
                "This draft has changed. Reopen Drafts before deleting it.", status=409
            )
        draft.delete()
        return ok
    if action == "history":
        row = get_object_or_404(rows, pk=r.POST["id"])
        versions = []
        if row.parent_id:
            row = get_object_or_404(rows, pk=row.parent_id)
            versions.append(row.data)
        doc = row.data
        for rev in row.revision_set.order_by("-id"):
            doc = jsonpatch.apply_patch(doc, json.loads(zlib.decompress(rev.patch)))
            versions.append(doc)
        return JsonResponse({"versions": versions})
    if action != "save":
        raise PermissionDenied
    data = json.loads(r.POST["data"])
    if not isinstance(data, dict) or not all(isinstance(v, str) for v in data.values()):
        raise PermissionDenied
    lock_catalog()
    if not normalize_recipe(data, rows):
        return HttpResponse(
            "Check categories and tags. Reload if they have changed.", status=409
        )
    publish = r.POST["publish"] == "yes"
    if publish and not data.get("title", "").strip():
        return HttpResponse("Enter a title", status=400)
    row = Recipe(owner=user)
    source_id = r.POST.get("copyFrom")
    if source_id:
        if r.POST.get("id") or not re.fullmatch(r"[1-9][0-9]{0,17}", source_id):
            return HttpResponse("Invalid copy source.", status=400)
        source = get_object_or_404(rows.select_for_update(), pk=source_id)
        if str(source.version) != r.POST.get("copyVersion"):
            return HttpResponse(
                "The original changed. Reopen it before copying.", status=409
            )
        if source.private and source.owner_id != user.id and r.POST["private"] != "yes":
            raise PermissionDenied
        row.form_id = source.form_id
        row.image = source.image
    if r.POST.get("id"):
        row = get_object_or_404(rows.select_for_update(), pk=r.POST["id"])
        if row.version != int(r.POST["version"]):
            return HttpResponse(
                "Another edit was saved. Export your edits before reloading.",
                status=409,
            )
        if row.private and row.owner_id != user.id and r.POST["private"] != "yes":
            raise PermissionDenied
        if not row.draft and not publish:
            row = Recipe(
                owner=user, parent=row, base=row.version, image=row.image, form=row.form
            )
    draft = None
    if publish and row.parent_id:
        draft = row
        row = get_object_or_404(rows.select_for_update(), pk=draft.parent_id)
        if row.private and row.owner_id != user.id and r.POST["private"] != "yes":
            raise PermissionDenied
        if row.version != draft.base:
            return HttpResponse(
                "Published recipe has changed. Review before merging.", status=409
            )
    if row.parent_id and row.parent.private and r.POST["private"] != "yes":
        raise PermissionDenied
    if publish and title_taken(data["title"], row):
        return duplicate_title()
    if row.pk and not row.draft:
        patch = jsonpatch.make_patch(data, row.data).to_string()
        Revision.objects.create(
            recipe=row, author=user, patch=zlib.compress(patch.encode())
        )
    if draft:
        row.image = draft.image
    if r.POST.get("removeImage") == "yes":
        row.image = ""
    if "image" in r.FILES:
        try:
            row.image = picture(r.FILES["image"])
        except (OSError, ValueError, Image.DecompressionBombError):
            transaction.set_rollback(True)
            return HttpResponse("Invalid image", status=400)
    form = r.POST.get("form")
    if form == "":
        row.form = None
    elif form and str(row.form_id) != form:
        row.form = get_object_or_404(Format, pk=form, current=True)
    row.private = r.POST["private"] == "yes"
    row.draft = not publish
    row.data = data
    row.version += 1
    row.save()
    if draft:
        draft.delete()
    return JsonResponse(serialize(row, user))


def logo(request, vector=False):
    if vector:
        return FileResponse(
            (Path(__file__).parent.parent / "logo.svg").open("rb"),
            content_type="image/svg+xml",
        )
    return FileResponse(
        (Path(__file__).parent.parent / "flower.png").open("rb"),
        content_type="image/png",
    )


# Only known screens can serve the app shell or be login destinations.
PAGE_PATH = (
    r"/(?:lists/(?:favorites|to-try|manage|list-[1-9][0-9]{0,14})|preferences|search|drafts|recipes|templates"
    r"|management(?:/(?:backups|accounts|languages|categories|dictionaries/(?:amounts|ingredients|tags)))?"
    r"|recipes/(?:new|[1-9][0-9]{0,14}(?:/edit)?)"
    r"|templates/(?:new|[1-9][0-9]{0,14}/edit))/"
)

urlpatterns = [
    re_path("^" + PAGE_PATH[1:] + "$", home),
    path("logo.svg", logo, {"vector": True}),
    path("flower.png", logo),
    path("", home),
    path("login/", signin),
    path("api/", api),
    path("inline/<uuid:token>/", inline_photo),
    path("photo/<int:pk>/", photo),
]


def browser_policy(get_response):
    def respond(request):
        response = get_response(request)
        # Existing templates use inline handlers and styles. Block third-party
        # resources, framing, plugins and off-site form submissions.
        response["Content-Security-Policy"] = (
            "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; "
            "form-action 'self'; object-src 'none'; img-src 'self' data: blob:; "
            "script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'"
        )
        response["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        return response

    return respond
