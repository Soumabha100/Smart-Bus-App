-- ==============================================================================
-- 01-provision-roles.sql
-- Least-privilege PostgreSQL role separation between:
--   1. smartbus_migrator        : Owns DDL & Flyway migrations (never used by HTTP web runtimes)
--   2. smartbus_public_runtime  : Public web app runtime (ZERO access to admin_ops)
--   3. smartbus_admin_runtime   : Local admin HTTP runtime (DML on catalog + admin_ops,
--                                 append-only on admin_audit_events, ZERO DDL / superuser)
-- Run as a privileged PostgreSQL admin role against a local or approved dev DB.
-- Replace placeholder passwords in psql / environment variables before executing!
-- ==============================================================================

\set ON_ERROR_STOP on

SELECT CASE
    WHEN NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'smartbus_migrator')
    THEN format('CREATE ROLE smartbus_migrator LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE', :'MIGRATOR_PASSWORD')
END AS ddl_stmt \gexec

SELECT CASE
    WHEN NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'smartbus_public_runtime')
    THEN format('CREATE ROLE smartbus_public_runtime LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE', :'PUBLIC_PASSWORD')
END AS ddl_stmt \gexec

SELECT CASE
    WHEN NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'smartbus_admin_runtime')
    THEN format('CREATE ROLE smartbus_admin_runtime LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE', :'ADMIN_RUNTIME_PASSWORD')
END AS ddl_stmt \gexec

-- Restrict default PUBLIC schema/table privileges
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON SCHEMA admin_ops FROM PUBLIC;

-- Public runtime gets access ONLY to public schema tables (never admin_ops)
GRANT USAGE ON SCHEMA public TO smartbus_public_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO smartbus_public_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO smartbus_public_runtime;
REVOKE ALL ON SCHEMA admin_ops FROM smartbus_public_runtime;

-- Admin HTTP runtime gets DML on catalog + admin_ops, NO DDL, NO passenger/AI PII write
GRANT USAGE ON SCHEMA public TO smartbus_admin_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON
    public.bus_operators,
    public.bus_stops,
    public.bus_cities,
    public.bus_stop_cities,
    public.bus_routes,
    public.bus_services,
    public.bus_route_stops
    TO smartbus_admin_runtime;
GRANT USAGE, SELECT ON SEQUENCE public.bus_route_stops_id_seq TO smartbus_admin_runtime;

-- Explicitly withhold passenger & AI PII tables from local admin runtime role
REVOKE ALL ON
    public.users,
    public.saved_travellers,
    public.ai_conversations,
    public.ai_chat_messages
    FROM smartbus_admin_runtime;

GRANT USAGE ON SCHEMA admin_ops TO smartbus_admin_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON
    admin_ops.admin_users,
    admin_ops.admin_sessions,
    admin_ops.admin_reauth_tokens,
    admin_ops.catalog_revisions,
    admin_ops.custom_field_definitions,
    admin_ops.operator_custom_values,
    admin_ops.stop_custom_values,
    admin_ops.city_custom_values,
    admin_ops.route_custom_values,
    admin_ops.service_custom_values,
    admin_ops.schema_change_drafts
    TO smartbus_admin_runtime;

-- Audit table is strictly append-only (SELECT + INSERT only)
GRANT SELECT, INSERT ON admin_ops.admin_audit_events TO smartbus_admin_runtime;
GRANT USAGE, SELECT ON SEQUENCE admin_ops.admin_audit_events_id_seq TO smartbus_admin_runtime;
REVOKE UPDATE, DELETE, TRUNCATE ON admin_ops.admin_audit_events FROM smartbus_admin_runtime;

-- Migrator role owns admin schema & public catalog DDL
GRANT ALL ON SCHEMA admin_ops TO smartbus_migrator;
GRANT ALL ON ALL TABLES IN SCHEMA admin_ops TO smartbus_migrator;
GRANT ALL ON ALL SEQUENCES IN SCHEMA admin_ops TO smartbus_migrator;
GRANT ALL ON SCHEMA public TO smartbus_migrator;
GRANT ALL ON ALL TABLES IN SCHEMA public TO smartbus_migrator;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO smartbus_migrator;
