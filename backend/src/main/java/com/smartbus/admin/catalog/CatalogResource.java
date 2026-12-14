package com.smartbus.admin.catalog;

import java.util.Arrays;
import java.util.Optional;
import java.util.Set;

/**
 * Closed allowlist of catalog resources accessible via One Go Bus Admin.
 * Excludes users, saved_travellers, AI history, system_heartbeat, Flyway history, secrets, and admin_ops.
 */
public enum CatalogResource {
    BUS_OPERATORS("bus_operators", "Operators", "bus_operators", "operator_id", false, Set.of("operator_id", "operator_name", "service_type", "created_at")),
    BUS_STOPS("bus_stops", "Stops", "bus_stops", "stop_id", false, Set.of("stop_id", "stop_name", "locality", "district", "state", "latitude", "longitude", "created_at")),
    BUS_CITIES("bus_cities", "Cities", "bus_cities", "city_id", false, Set.of("city_id", "city_name", "district", "state")),
    BUS_STOP_CITIES("bus_stop_cities", "Stop-City Mappings", "bus_stop_cities", "stop_id", true, Set.of("stop_id", "city_id")),
    BUS_ROUTES("bus_routes", "Routes", "bus_routes", "route_id", false, Set.of("route_id", "public_route_number", "direction", "service_category", "origin_stop_id", "destination_stop_id", "verification_status", "created_at")),
    BUS_ROUTE_STOPS("bus_route_stops", "Route Stops", "bus_route_stops", "id", false, Set.of("id", "route_id", "stop_sequence", "stop_id", "pickup_allowed", "dropoff_allowed")),
    BUS_SERVICES("bus_services", "Bus Services", "bus_services", "route_id", false, Set.of("route_id", "operator_id", "published_bus_name", "coach_type", "is_ac", "seat_type", "calendar_id", "first_departure", "last_departure", "frequency_min_minutes", "typical_duration_minutes", "min_fare_inr", "verification_status", "created_at"));

    private final String resourceName;
    private final String displayName;
    private final String tableName;
    private final String defaultSortColumn;
    private final boolean compositeKey;
    private final Set<String> sortableColumns;

    CatalogResource(
        String resourceName,
        String displayName,
        String tableName,
        String defaultSortColumn,
        boolean compositeKey,
        Set<String> sortableColumns
    ) {
        this.resourceName = resourceName;
        this.displayName = displayName;
        this.tableName = tableName;
        this.defaultSortColumn = defaultSortColumn;
        this.compositeKey = compositeKey;
        this.sortableColumns = sortableColumns;
    }

    public String getResourceName() {
        return resourceName;
    }

    public String getDisplayName() {
        return displayName;
    }

    public String getTableName() {
        return tableName;
    }

    public String getDefaultSortColumn() {
        return defaultSortColumn;
    }

    public boolean isCompositeKey() {
        return compositeKey;
    }

    public String resolveSortColumn(String requested) {
        if (requested != null && sortableColumns.contains(requested)) {
            return requested;
        }
        return defaultSortColumn;
    }

    public static Optional<CatalogResource> fromPath(String path) {
        if (path == null) return Optional.empty();
        return Arrays.stream(values())
            .filter(r -> r.resourceName.equalsIgnoreCase(path.trim()))
            .findFirst();
    }
}
