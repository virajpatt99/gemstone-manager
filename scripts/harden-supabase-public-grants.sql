-- Task 4B: Supabase public schema grant hardening
-- Revokes PostgREST-facing privileges from anon/authenticated only.
-- Does NOT touch service_role, postgres, RLS, schema USAGE, or data.
--
-- Part 1 runs via DATABASE_URL (postgres role).
-- Part 2 targets supabase_admin default privileges; see apply script notes.

-- ── Part 1: postgres session (transactional) ───────────────────────────────
BEGIN;

REVOKE ALL PRIVILEGES ON ALL TABLES    IN SCHEMA public FROM anon, authenticated;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM anon, authenticated;

COMMIT;

-- ── Part 2: supabase_admin default privileges (separate statements) ────────
-- The postgres pooler role cannot ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin
-- (permission denied on hosted Supabase). Apply script attempts these separately;
-- if they fail, run via a supabase_admin session when available.
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM anon, authenticated;
