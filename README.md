# Nepitella

## Quick start on the deployed host
Open the configured HTTPS address over the existing VPN. For initial administrator setup run bash connect.sh over SSH. Verify the self-signed certificate fingerprint before entering credentials.

## Writing
Use one ingredient per line with pipe-separated name, amount, unit, policy (exact, whole, up, fixed), group and alias. Omit an amount to use step totals. One step per line. Type flour (250 g) or flour **(250 g)**. Use the same unit throughout. Unqualified mentions add nothing. The current parser recognizes the word before a decimal amount. Check multiword names manually and give them a unique one-word alias. Enter variation names on separate lines. Prefix a step with [Name] for that variation or [multiple] to show it only for split batches. Quantities are based on the default portion count. Check totals before cooking.

Ctrl+S saves a draft. Publish updates the shared version. Open Management to create accounts or copy a template prompt. Export results downloads JSON for the current search. This omits photo bytes, revisions and accounts.

## Operations
Run commands in the Nepitella checkout. Use docker compose ps, docker compose logs --tail 50 web and docker compose up -d --build web. The certificate expires after one year. Replace cert/server.crt and cert/server.key, copy the key into the media volume at /data/server.key owned by UID 10001 with mode 600, and restart web.

The host crontab runs backup.sh at 03:12 daily. Backups are local and unpruned. Store backup.key and .env separately and securely off-host along with copies of backups. SECRET_KEY is needed to decrypt authenticator seeds. To extract into an empty restricted directory, use openssl enc -d -aes-256-cbc -pbkdf2 -iter 300000 -pass file:backup.key -in ARCHIVE | tar -xf - -C DIRECTORY. Restore db.dump with pg_restore into an empty database as postgres, run bash provision.sh for grants, restore media.tar under /data and verify before switching. Never overwrite live volumes during a restore drill.

See DESIGN.md for boundaries and limitations.
