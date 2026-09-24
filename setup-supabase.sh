#!/bin/bash
# Applies the schema + owner login to your Supabase DB.
# Run this in Terminal.app:  bash setup-supabase.sh
set -e
cd "$(dirname "$0")"
set -a; source .env; set +a   # load DATABASE_URL etc. from .env

echo "→ Creating tables on Supabase..."
docker exec -i suvarna-pg psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f - < supabase-schema.sql

echo "→ Creating owner login (Viraj / 8306409871 / PIN 1234)..."
docker exec -i suvarna-pg psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f - < supabase-owner.sql

echo "→ Verifying..."
docker exec -i suvarna-pg psql "$DATABASE_URL" -tAc \
  "select 'tables: '||count(*) from information_schema.tables where table_schema='public';
   select 'owner: '||name||' / '||mobile from users where role='owner';"

echo "✅ Supabase is set up."
