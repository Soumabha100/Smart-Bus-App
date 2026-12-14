-- V101__create_custom_fields_and_schema_drafts.sql
-- Admin-only custom metadata definitions with strictly typed per-resource FK value tables
-- and reviewed schema change draft tracking.

CREATE TABLE IF NOT EXISTS admin_ops.custom_field_definitions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    resource_type VARCHAR(32) NOT NULL CHECK (
        resource_type IN ('bus_operators', 'bus_stops', 'bus_cities', 'bus_routes', 'bus_services')
    ),
    field_key VARCHAR(64) NOT NULL,
    label VARCHAR(120) NOT NULL,
    help_text VARCHAR(280) NULL,
    field_type VARCHAR(24) NOT NULL CHECK (
        field_type IN ('TEXT', 'NOTES', 'INTEGER', 'DECIMAL', 'DATE', 'BOOLEAN', 'SELECT')
    ),
    options_json JSONB NULL,
    display_order INTEGER NOT NULL DEFAULT 0,
    required_on_entry BOOLEAN NOT NULL DEFAULT FALSE,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    revision BIGINT NOT NULL DEFAULT 1,
    created_by VARCHAR(64) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_custom_field_resource_key UNIQUE (resource_type, field_key)
);

-- Typed FK value tables per catalog resource (no unvalidated polymorphic row IDs)
CREATE TABLE IF NOT EXISTS admin_ops.operator_custom_values (
    operator_id VARCHAR(64) NOT NULL REFERENCES public.bus_operators(operator_id) ON DELETE CASCADE,
    field_definition_id UUID NOT NULL REFERENCES admin_ops.custom_field_definitions(id) ON DELETE CASCADE,
    val_text TEXT NULL,
    val_integer BIGINT NULL,
    val_decimal NUMERIC(18, 4) NULL,
    val_date DATE NULL,
    val_boolean BOOLEAN NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (operator_id, field_definition_id)
);

CREATE TABLE IF NOT EXISTS admin_ops.stop_custom_values (
    stop_id VARCHAR(80) NOT NULL REFERENCES public.bus_stops(stop_id) ON DELETE CASCADE,
    field_definition_id UUID NOT NULL REFERENCES admin_ops.custom_field_definitions(id) ON DELETE CASCADE,
    val_text TEXT NULL,
    val_integer BIGINT NULL,
    val_decimal NUMERIC(18, 4) NULL,
    val_date DATE NULL,
    val_boolean BOOLEAN NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (stop_id, field_definition_id)
);

CREATE TABLE IF NOT EXISTS admin_ops.city_custom_values (
    city_id VARCHAR(64) NOT NULL REFERENCES public.bus_cities(city_id) ON DELETE CASCADE,
    field_definition_id UUID NOT NULL REFERENCES admin_ops.custom_field_definitions(id) ON DELETE CASCADE,
    val_text TEXT NULL,
    val_integer BIGINT NULL,
    val_decimal NUMERIC(18, 4) NULL,
    val_date DATE NULL,
    val_boolean BOOLEAN NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (city_id, field_definition_id)
);

CREATE TABLE IF NOT EXISTS admin_ops.route_custom_values (
    route_id VARCHAR(80) NOT NULL REFERENCES public.bus_routes(route_id) ON DELETE CASCADE,
    field_definition_id UUID NOT NULL REFERENCES admin_ops.custom_field_definitions(id) ON DELETE CASCADE,
    val_text TEXT NULL,
    val_integer BIGINT NULL,
    val_decimal NUMERIC(18, 4) NULL,
    val_date DATE NULL,
    val_boolean BOOLEAN NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (route_id, field_definition_id)
);

CREATE TABLE IF NOT EXISTS admin_ops.service_custom_values (
    route_id VARCHAR(80) NOT NULL REFERENCES public.bus_services(route_id) ON DELETE CASCADE,
    field_definition_id UUID NOT NULL REFERENCES admin_ops.custom_field_definitions(id) ON DELETE CASCADE,
    val_text TEXT NULL,
    val_integer BIGINT NULL,
    val_decimal NUMERIC(18, 4) NULL,
    val_date DATE NULL,
    val_boolean BOOLEAN NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (route_id, field_definition_id)
);

CREATE TABLE IF NOT EXISTS admin_ops.schema_change_drafts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    target_table VARCHAR(64) NOT NULL,
    operation_type VARCHAR(32) NOT NULL CHECK (
        operation_type IN ('ADD_NULLABLE_COLUMN', 'ADD_FOREIGN_KEY', 'NEW_CATALOG_TABLE', 'STAGED_RENAME_PLAN')
    ),
    identifier VARCHAR(64) NOT NULL,
    data_type VARCHAR(48) NULL,
    reference_table VARCHAR(64) NULL,
    reference_column VARCHAR(64) NULL,
    migration_filename VARCHAR(160) NOT NULL,
    sql_preview TEXT NOT NULL,
    impact_json JSONB NOT NULL,
    status VARCHAR(24) NOT NULL CHECK (status IN ('DRAFT', 'EXPORTED', 'VERIFIED_IN_DB')),
    created_by VARCHAR(64) NOT NULL,
    verified_at TIMESTAMP WITH TIME ZONE NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
