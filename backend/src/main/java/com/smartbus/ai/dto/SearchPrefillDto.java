package com.smartbus.ai.dto;

public record SearchPrefillDto(
    String from,
    String to,
    String date,
    Integer maxPrice,
    Boolean isAc,
    String serviceType
) {
}
