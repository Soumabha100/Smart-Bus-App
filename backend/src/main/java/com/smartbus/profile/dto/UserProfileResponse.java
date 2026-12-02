package com.smartbus.profile.dto;

import com.smartbus.auth.entity.Role;
import com.smartbus.auth.entity.User;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

public record UserProfileResponse(
    UUID id,
    String firstName,
    String lastName,
    String email,
    String phone,
    Role role,
    LocalDateTime createdAt,
    String gender,
    String emergencyContactName,
    String emergencyContactPhone,
    String avatarUrl,
    String seatPreference,
    String coachPreference,
    String preferredBoardingHub,
    List<SavedTravellerDto> savedTravellers
) {
    public static UserProfileResponse from(User user, List<SavedTravellerDto> savedTravellers) {
        return new UserProfileResponse(
            user.getId(),
            user.getFirstName(),
            user.getLastName(),
            user.getEmail(),
            user.getPhone(),
            user.getRole(),
            user.getCreatedAt(),
            user.getGender(),
            user.getEmergencyContactName(),
            user.getEmergencyContactPhone(),
            user.getAvatarUrl(),
            user.getSeatPreference(),
            user.getCoachPreference(),
            user.getPreferredBoardingHub(),
            savedTravellers
        );
    }
}
