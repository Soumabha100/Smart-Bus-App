package com.smartbus.catalog.dto;

import java.util.List;

public record PagedBusRoutesResponse(
    List<BusRouteSummaryDto> items,
    int page,
    int size,
    long totalElements,
    int totalPages,
    boolean hasNext,
    boolean hasPrevious
) {}
