package com.smartbus.profile.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.List;

public record UpdateTravelPreferencesRequest(
    @NotBlank(message = "Seat preference is required")
    @Pattern(
        regexp = "^(lower_window|upper_sleeper|aisle|any)$",
        message = "Seat preference must be lower_window, upper_sleeper, aisle, or any"
    )
    String seatPreference,

    @NotBlank(message = "Coach preference is required")
    @Pattern(
        regexp = "^(any|ac-sleeper|ac-seater|non-ac)$",
        message = "Coach preference must be any, ac-sleeper, ac-seater, or non-ac"
    )
    String coachPreference,

    @NotBlank(message = "Preferred boarding hub is required")
    @Size(max = 120, message = "Preferred boarding hub must not exceed 120 characters")
    String preferredBoardingHub,

    @NotNull(message = "Saved travellers list is required")
    @Size(max = 6, message = "At most 6 saved travellers are allowed per profile")
    List<@Valid SavedTravellerDto> savedTravellers
) {}
