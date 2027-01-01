# syntax=docker/dockerfile:1.19
FROM python:3.15-slim AS common
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir --no-deps -r requirements.txt && pip check
RUN useradd -u 10001 -m nepitella && mkdir /data && chown nepitella /data
RUN install -d -m 0750 -o 1000 -g 10001 /run/nepitella-reset
COPY app.css appearance.js base.html home.html login.html locale.js client.js logo.svg flower.png settings.py wsgi.py ruff.toml ./
COPY --exclude=demo_reset.py --exclude=backup_reset.py --exclude=test*.py book/ ./book/
RUN test ! -e book/demo_reset.py && test ! -e book/backup_reset.py
RUN chmod -R a+rX /app/book
USER nepitella
ENV PYTHONDONTWRITEBYTECODE=1 DJANGO_SETTINGS_MODULE=settings
CMD ["gunicorn","--bind=0.0.0.0:8000","--timeout=30","--workers=2","wsgi:application"]

FROM common AS profile1
COPY --chmod=644 book/demo_reset.py book/backup_reset.py ./book/

FROM profile1 AS checks
COPY --chmod=644 book/test*.py ./book/

FROM common AS profile0
RUN test ! -e book/demo_reset.py && test ! -e book/backup_reset.py
