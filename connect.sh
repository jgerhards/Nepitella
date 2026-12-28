#!/bin/bash
set -e
if docker compose exec -T web python -m django shell -c 'from django.contrib.auth.models import User; exit(User.objects.filter(is_superuser=True).exists())' >/dev/null; then
 docker compose exec web python -m django createsuperuser
fi
echo "Open the configured Nepitella HTTPS address."
