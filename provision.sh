#!/bin/bash
set -euo pipefail
umask 077
if ! grep -q '^APP_PASSWORD=' .env; then
 echo "APP_PASSWORD=$(openssl rand -hex 32)" >> .env
fi
source .env
docker compose exec -T db psql -U postgres -v ON_ERROR_STOP=1 <<SQL
SELECT 'CREATE ROLE nepitella_app LOGIN' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='nepitella_app') \gexec
ALTER ROLE nepitella_app PASSWORD '$APP_PASSWORD';
GRANT USAGE ON SCHEMA public TO nepitella_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO nepitella_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO nepitella_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO nepitella_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO nepitella_app;
SQL
