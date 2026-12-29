FROM python:3.13-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir --no-deps -r requirements.txt && pip check
RUN useradd -u 10001 -m nepitella && mkdir /data && chown nepitella /data
RUN install -d -m 0750 -o 1000 -g 10001 /run/nepitella-reset
COPY . .
RUN chmod -R a+rX /app/book
USER nepitella
ENV PYTHONDONTWRITEBYTECODE=1 DJANGO_SETTINGS_MODULE=settings
CMD ["gunicorn","--bind=0.0.0.0:8000","--timeout=30","--workers=2","wsgi:application"]
