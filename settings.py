import os
import re
import sys
from pathlib import Path

from book.deployment import runtime

DEPLOYMENT = runtime(
    os.environ,
    Path(__file__).with_name("demo.js").is_file(),
    Path("/run/secrets"),
    sys.argv,
)
SECRET_KEY = DEPLOYMENT["key"] if DEPLOYMENT else os.environ["SECRET_KEY"]
ALLOWED_HOSTS = ["localhost", "127.0.0.1", os.environ.get("COOKBOOK_HOST", "localhost")]
ROOT_URLCONF = "book.views"
INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "book",
]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "book.views.browser_policy",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "book.views.session_guard",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": "postgres",
        "USER": DEPLOYMENT["role"]
        if DEPLOYMENT
        else os.getenv("DB_USER", "nepitella_app"),
        "PASSWORD": DEPLOYMENT["password"]
        if DEPLOYMENT
        else os.environ["APP_PASSWORD"],
        "HOST": "db",
    }
}
TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": ["/app"],
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
            ]
        },
    }
]
SESSION_COOKIE_SECURE = CSRF_COOKIE_SECURE = True
SESSION_COOKIE_AGE = 43200
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
MEDIA_ROOT = "/data"
TIME_ZONE = "UTC"
LOGIN_URL = "/login/"
DATA_UPLOAD_MAX_MEMORY_SIZE = 4000000
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.filebased.FileBasedCache",
        "LOCATION": "/tmp/limits",
    }
}
DEMO_RESET = os.environ.get("NEPITELLA_DEMO_RESET") == "1"
SECURE_SSL_REDIRECT = True
SECURE_REFERRER_POLICY = "same-origin"
SESSION_COOKIE_SAMESITE = "Strict"
CSRF_COOKIE_SAMESITE = "Strict"
# Enable only on a hostname with a trusted, renewable certificate.
SECURE_HSTS_SECONDS = int(os.getenv("HSTS_SECONDS", "0"))
SECURE_HSTS_INCLUDE_SUBDOMAINS = os.getenv("HSTS_INCLUDE_SUBDOMAINS") == "1"
SECURE_HSTS_PRELOAD = os.getenv("HSTS_PRELOAD") == "1"

BREACHED_DIGESTS = frozenset()
if os.getenv("BREACHED_PASSWORD_FILE"):
    blocked = (
        Path(os.environ["BREACHED_PASSWORD_FILE"])
        .read_text(encoding="ascii")
        .splitlines()
    )
    if not blocked or any(
        not re.fullmatch("[a-fA-F0-9]{64}", item) for item in blocked
    ):
        raise ValueError("Invalid local breached password index")
    BREACHED_DIGESTS = frozenset(item.lower() for item in blocked)
    del blocked

DATA_UPLOAD_MAX_NUMBER_FIELDS = 80
DATA_UPLOAD_MAX_NUMBER_FILES = 1
FILE_UPLOAD_MAX_MEMORY_SIZE = 1024 * 1024

if DEPLOYMENT:
    CACHES["default"]["LOCATION"] = "/run/transient/limits"
    ALLOWED_HOSTS = [DEPLOYMENT["host"]]
    CSRF_TRUSTED_ORIGINS = ["https://" + DEPLOYMENT["host"]]
    SESSION_COOKIE_NAME = "__Host-" + DEPLOYMENT["profile"] + "-session"
    CSRF_COOKIE_NAME = "__Host-" + DEPLOYMENT["profile"] + "-csrf"
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    DEBUG = False
