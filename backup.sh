#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
# The web app can select an hour only. Commands, paths and keys stay on the host.
if [[ ${1:-} == --scheduled ]]; then
    hour=$(docker compose exec -T db psql -U postgres -AtX -v ON_ERROR_STOP=1 -c 'SELECT COALESCE((SELECT hour FROM book_backupschedule WHERE id=1),3)')
    [[ $hour =~ ^([0-9]|1[0-9]|2[0-3])$ ]] || exit 1
    [[ $hour == "$(date -u +%-H)" ]] || exit 0
fi
mkdir -p backups
exec 9>backups/lock
flock -n 9
tmp=$(mktemp -d)
trap 'rm -f "$tmp/db.dump" "$tmp/media.tar" "$tmp/archive.enc"; rmdir "$tmp"' EXIT
docker compose exec -T db pg_dump -U postgres -Fc postgres > "$tmp/db.dump"
docker compose exec -T db pg_restore -l < "$tmp/db.dump" > /dev/null
docker compose exec -T web tar -C /data --exclude=server.key -cf - . > "$tmp/media.tar"
tar -C "$tmp" -cf - db.dump media.tar | openssl enc -aes-256-cbc -salt -pbkdf2 -iter 300000 -pass file:backup.key -out "$tmp/archive.enc"
mv "$tmp/archive.enc" "backups/$(date -u +%Y%m%dT%H%M%SZ).enc"
