package com.smartbus.profile.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record UpdatePersonalProfileRequest(
    @NotBlank(message = "Full name is required")
    @Size(min = 2, max = 100, message = "Full name must be between 2 and 100 characters")
    String fullName,

    @NotBlank(message = "Phone number is required")
    @Pattern(regexp = "^[0-9+ -]{10,20}$", message = "Phone number must be valid (10-20 characters)")
    String phone,

    @Size(max = 24, message = "Gender must not exceed 24 characters")
    String gender,

    @Size(max = 120, message = "Emergency contact name must not exceed 120 characters")
    String emergencyContactName,

    @Size(max = 24, message = "Emergency contact phone must not exceed 24 characters")
    String emergencyContactPhone,

    @Size(max = 1000, message = "Avatar URL is too long")
    String avatarUrl
) {}
