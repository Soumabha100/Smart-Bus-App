package com.smartbus.profile.dto;

import com.smartbus.profile.entity.SavedTraveller;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record SavedTravellerDto(
    String id,

    @NotBlank(message = "Full name is required")
    @Size(min = 2, max = 100, message = "Full name must be between 2 and 100 characters")
    String fullName,

    @NotNull(message = "Age is required")
    @Min(value = 1, message = "Age must be at least 1")
    @Max(value = 120, message = "Age must not exceed 120")
    Integer age,

    @NotBlank(message = "Gender is required")
    @Pattern(regexp = "^(female|male|other)$", message = "Gender must be female, male, or other")
    String gender
) {
    public static SavedTravellerDto fromEntity(SavedTraveller entity) {
        return new SavedTravellerDto(
            entity.getId() != null ? entity.getId().toString() : null,
            entity.getFullName(),
            entity.getAge(),
            entity.getGender()
        );
    }
}
