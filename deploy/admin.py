"""Create the first administrator interactively inside the future web image."""

import getpass
import json
from pathlib import Path

import django


def bootstrap():
    django.setup()
    from django.conf import settings
    from django.db import transaction

    from book.models import Preferences, User
    from book.views import acceptable

    config = json.loads(Path("/config/admin.json").read_text())
    if settings.DEPLOYMENT["profile"] != config["profile"]:
        raise SystemExit("Wrong installation profile")
    if User.objects.exists():
        if not User.objects.filter(is_superuser=True, is_active=True).exists():
            raise SystemExit("Existing accounts require operator review")
        print("Existing admin retained")
        return
    password = getpass.getpass("Initial administrator password: ")
    if not acceptable(password, False) or password != getpass.getpass(
        "Repeat password: "
    ):
        raise SystemExit("Use a matching, uncommon passphrase of 15 to 256 characters")
    with transaction.atomic():
        admin = User.objects.create_superuser(config["username"], password=password)
        if admin.pk != 1 and settings.DEMO_RESET:
            raise SystemExit("Unexpected demo database. Verify prior initialization.")
        Preferences.objects.create(user=admin, language=config["language"])


if __name__ == "__main__":
    bootstrap()
