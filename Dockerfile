FROM python:3.13-slim
WORKDIR /app
RUN pip install --no-cache-dir 'Django>=5.2,<5.3' 'psycopg[binary]>=3.2,<4' gunicorn django-otp 'qrcode[pil]' cryptography ruff pyotp jsonpatch
RUN useradd -u 10001 -m nepitella && mkdir /data && chown nepitella /data
COPY . .
RUN chmod -R a+rX /app/book
USER nepitella
ENV PYTHONDONTWRITEBYTECODE=1 DJANGO_SETTINGS_MODULE=settings
CMD ["gunicorn","--bind=0.0.0.0:8000","--timeout=30","--workers=2","wsgi:application"]
