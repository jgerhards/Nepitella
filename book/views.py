import base64, io, json, time, zlib, hashlib
import pyotp, qrcode, jsonpatch
from cryptography.fernet import Fernet
from django.conf import settings
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.decorators import login_required
from django.core.cache import cache
from django.core.exceptions import PermissionDenied
from django.db import transaction
from django.db.models import Q
from django.http import JsonResponse, HttpResponse, FileResponse
from django.shortcuts import render, redirect, get_object_or_404
from django.urls import path
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_POST
from .models import User, Preferences, Recipe, Format, Revision

cipher = Fernet(
    base64.urlsafe_b64encode(hashlib.sha256(settings.SECRET_KEY.encode()).digest())
)


@never_cache
@transaction.atomic
def signin(r):
    context = {}
    if r.method == "POST":
        name = r.POST.get("username", "")
        key = "login-" + hashlib.sha256(name.encode()).hexdigest()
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
                        pyotp.TOTP(secret).provisioning_uri(name, issuer_name="Nepitella")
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
            return redirect("/")
        cache.set(key, cache.get(key, 0) + 1, 300)
        context["error"] = "Sign-in failed"
    return render(r, "login.html", context)


def accessible(user, pref, review=False):
    rows = Recipe.objects.all()
    if user.is_staff and not pref.secret:
        raise PermissionDenied
    if not user.is_staff:
        return rows.filter(draft=False, private=False)
    if review and (pref.review or user.is_superuser):
        return rows
    return rows.filter(Q(private=False) | Q(owner=user))


def serialize(row, user):
    data = row.data.copy()
    if not user.is_staff:
        data.pop("editorial", None)
    return dict(
        data=data,
        id=row.pk,
        version=row.version,
        private=row.private,
        draft=row.draft,
        owner=row.owner_id,
        date=row.created.isoformat(),
        form=row.form_id,
        image=bool(row.image),
    )


@login_required
@never_cache
def home(r):
    return render(r, "home.html")


@login_required
@never_cache
def photo(r, pk):
    pref, _ = Preferences.objects.get_or_create(user=r.user)
    row = get_object_or_404(
        accessible(r.user, pref, r.session.get("review", 0) > time.time()), pk=pk
    )
    if r.user.is_staff and not r.session.get("verified"):
        raise PermissionDenied
    if not row.image:
        raise PermissionDenied
    return FileResponse(row.image.open(), content_type="image/jpeg")


@login_required
@require_POST
@transaction.atomic
def api(r):
    user = r.user
    pref, _ = Preferences.objects.get_or_create(user=user)
    if user.is_staff and not r.session.get("verified"):
        raise PermissionDenied
    action = r.POST["action"]
    manager = user.is_superuser or (user.is_staff and pref.manager)
    review = user.is_superuser or (user.is_staff and pref.review)
    rows = accessible(user, pref, r.session.get("review", 0) > time.time())
    ok = JsonResponse({"ok": True})
    if action == "logout":
        logout(r)
        return ok
    if action == "load":
        return JsonResponse(
            dict(
                uid=user.pk,
                staff=user.is_staff,
                manager=manager,
                review=review,
                offset=pref.offset,
                overrides=pref.overrides,
                rows=[serialize(x, user) for x in rows.order_by("-id")],
                formats=list(Format.objects.values()) if user.is_staff else [],
                accounts=list(
                    User.objects.values(
                        "id",
                        "username",
                        "is_staff",
                        "is_active",
                        "is_superuser",
                        "preferences__review",
                        "preferences__manager",
                    )
                )
                if manager
                else [],
            )
        )
    if action == "timer":
        pref.offset = int(r.POST["offset"])
        pref.overrides = json.loads(r.POST["overrides"])
        pref.save(update_fields=["offset", "overrides"])
        return ok
    if not user.is_staff:
        raise PermissionDenied
    if action == "review" and review:
        r.session["review"] = time.time() + 300 if r.POST["show"] == "yes" else 0
        return ok
    if action == "account" and manager:
        if r.POST.get("id"):
            account = get_object_or_404(User, pk=r.POST["id"], is_superuser=False)
            if account == user:
                raise PermissionDenied
        else:
            if len(r.POST["password"]) < 14 or not r.POST["username"].strip():
                return HttpResponse(
                    "Use a name and at least 14 password characters", status=400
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
            defaults=dict(
                manager=account.is_staff and r.POST["manager"] == "yes",
                review=account.is_staff and r.POST["review"] == "yes",
            ),
        )
        return ok
    if action == "format":
        Format.objects.filter(name=r.POST["name"]).update(current=False)
        Format.objects.create(name=r.POST["name"], fields=r.POST["fields"])
        return ok
    if action == "history":
        row = get_object_or_404(rows, pk=r.POST["id"])
        doc = row.data
        versions = []
        for rev in row.revision_set.order_by("-id"):
            doc = jsonpatch.apply_patch(doc, json.loads(zlib.decompress(rev.patch)))
            versions.append(doc)
        return JsonResponse({"versions": versions})
    if action != "save":
        raise PermissionDenied
    data = json.loads(r.POST["data"])
    if not isinstance(data, dict) or not all(isinstance(v, str) for v in data.values()):
        raise PermissionDenied
    publish = r.POST["publish"] == "yes"
    if publish and not data.get("title", "").strip():
        return HttpResponse("Enter a title", status=400)
    row = Recipe(owner=user)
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
    if row.pk and not row.draft:
        patch = jsonpatch.make_patch(data, row.data).to_string()
        Revision.objects.create(
            recipe=row, author=user, patch=zlib.compress(patch.encode())
        )
    if draft:
        row.image = draft.image
    if "image" in r.FILES:
        from PIL import Image
        from django.core.files.base import ContentFile

        upload = r.FILES["image"]
        if upload.size > 8000000:
            raise PermissionDenied
        try:
            img = Image.open(upload, formats=["JPEG", "PNG", "WEBP"])
            if img.width * img.height > 20000000:
                raise ValueError
            img.thumbnail((1800, 1800))
            buf = io.BytesIO()
            img.convert("RGB").save(buf, "JPEG", quality=88)
            row.image = ContentFile(buf.getvalue(), name="photo.jpg")
        except (OSError, ValueError):
            transaction.set_rollback(True)
            return HttpResponse("Invalid image", status=400)
    form = r.POST.get("form")
    if form and str(row.form_id) != form:
        row.form = get_object_or_404(Format, pk=form, current=True)
    row.private = r.POST["private"] == "yes"
    row.draft = not publish
    row.data = data
    row.version += 1
    row.save()
    if draft:
        draft.delete()
    return JsonResponse(serialize(row, user))


urlpatterns = [
    path("", home),
    path("login/", signin),
    path("api/", api),
    path("photo/<int:pk>/", photo),
]
