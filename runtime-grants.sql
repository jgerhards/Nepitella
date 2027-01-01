-- Run against the dedicated cookbook database after migrations.
\getenv app_password APP_PASSWORD
BEGIN;
SELECT 'CREATE ROLE nepitella_app LOGIN' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='nepitella_app') \gexec
ALTER ROLE nepitella_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'app_password';
ALTER ROLE nepitella_app SET statement_timeout = '10s';
ALTER ROLE nepitella_app SET lock_timeout = '4s';
ALTER ROLE nepitella_app SET idle_in_transaction_session_timeout = '20s';
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM nepitella_app;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM nepitella_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM nepitella_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM nepitella_app;
GRANT USAGE ON SCHEMA public TO nepitella_app;
GRANT SELECT, INSERT, UPDATE ON auth_user, book_preferences, book_language, book_format, book_backupschedule TO nepitella_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON django_session, book_recipe, book_catalogentry, book_ingredient, book_ingredientlabel, book_amountterm, book_recipelist, book_recipelist_recipes, book_preferences_favorites, book_preferences_to_try TO nepitella_app;
GRANT SELECT, INSERT, DELETE ON book_revision TO nepitella_app;
\if :demo
GRANT DELETE ON auth_user, book_preferences, book_language, book_format TO nepitella_app;
GRANT SELECT, DELETE ON auth_user_groups, auth_user_user_permissions TO nepitella_app;
\endif
SELECT format('GRANT USAGE ON SEQUENCE public.%I TO nepitella_app',relname)
FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='S'
AND (left(relname,5)='book_' OR relname='auth_user_id_seq') \gexec
SELECT (
    has_table_privilege('nepitella_app','book_recipe','DELETE')
    AND has_table_privilege('nepitella_app','auth_user','DELETE') = :'demo'::boolean
    AND NOT has_table_privilege('nepitella_app','django_migrations','UPDATE')
    AND NOT has_table_privilege('nepitella_app','book_recipe','TRUNCATE')
    AND NOT has_schema_privilege('nepitella_app','public','CREATE')
) AS grants_ok \gset
\if :grants_ok
COMMIT;
\else
ROLLBACK;
DO $$ BEGIN RAISE EXCEPTION 'Unexpected cookbook runtime privileges. No grants were changed.'; END $$;
\endif
