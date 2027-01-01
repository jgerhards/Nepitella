#!/bin/bash
set -euo pipefail
umask 077
if ! grep -q '^APP_PASSWORD=' .env; then
 echo "APP_PASSWORD=$(openssl rand -hex 32)" >> .env
fi
source .env
export APP_PASSWORD
docker compose exec -T -e APP_PASSWORD db psql -X -U postgres -v ON_ERROR_STOP=1 -v demo="${NEPITELLA_DEMO_RESET:-0}" < runtime-grants.sql
