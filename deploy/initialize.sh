#!/bin/bash
# New deployment host only. Ingress is deliberately separate.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
export COMPOSE_FILE=compose.yaml
unset COMPOSE_PROJECT_NAME COMPOSE_PROFILES
profile=$(python3 -c 'import json; print(json.load(open("admin.json"))["profile"])')
case "$profile" in
  stable) demo=0 ;;
  development) demo=1 ;;
  *) exit 2 ;;
esac
test "$(basename "$PWD")" = "$profile"
test "$(stat -c %a secrets)" = 700
for key in application postgres django; do
  test -f "secrets/$key" && test ! -L "secrets/$key" || exit 2
  grep -Eq '^[0-9a-f]{96}$' "secrets/$key" || exit 2
done
test "$(cat secrets/application secrets/postgres secrets/django | sort -u | wc -l)" = 3
if [ "$demo" = 1 ]; then
  test "$(stat -c %u backups)" = 1000 || { echo "Demo backup directory must belong to UID 1000"; exit 1; }
fi
docker compose --profile maintenance config --quiet
docker compose run --rm --no-deps -T web python -m django check
docker compose up -d --wait db
docker compose --profile maintenance run --rm -T migrate
{ cat secrets/application; cat runtime-grants.sql; } | docker compose exec -T db sh -ec '
  read -r APP_PASSWORD
  export APP_PASSWORD
  exec psql -X -U postgres -v ON_ERROR_STOP=1 -v demo="$1"
' sh "$demo"
docker compose run --rm --no-deps -v "$PWD/admin.py:/config/admin.py:ro" -v "$PWD/admin.json:/config/admin.json:ro" web python /config/admin.py
if [ "$demo" = 1 ]; then docker compose up -d --wait backup-reset; fi
docker compose up -d --wait web
docker compose exec -T web python -m book.deployment
