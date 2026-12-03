#!/bin/sh
# Runs once on first boot: a login role the hosted web app uses, able to read and nothing else.
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<SQL
CREATE ROLE web_reader LOGIN PASSWORD '${WEB_READER_PASSWORD}';
GRANT CONNECT ON DATABASE $POSTGRES_DB TO web_reader;
GRANT USAGE ON SCHEMA public TO web_reader;
ALTER DEFAULT PRIVILEGES FOR ROLE $POSTGRES_USER IN SCHEMA public GRANT SELECT ON TABLES TO web_reader;
SQL
