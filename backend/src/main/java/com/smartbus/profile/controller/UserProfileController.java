package com.smartbus.profile.controller;

import com.smartbus.auth.entity.User;
import com.smartbus.profile.dto.UpdatePersonalProfileRequest;
import com.smartbus.profile.dto.UpdateTravelPreferencesRequest;
import com.smartbus.profile.dto.UserProfileResponse;
import com.smartbus.profile.service.UserProfileService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/users/me")
@Tag(name = "Traveler Profile", description = "Persist traveler personal info, booking preferences, and saved co-travellers")
public class UserProfileController {

    private final UserProfileService userProfileService;

    public UserProfileController(UserProfileService userProfileService) {
        this.userProfileService = userProfileService;
    }

    @GetMapping
    @Operation(summary = "Get current traveler profile", description = "Returns personal info, travel defaults, and up to 6 saved co-travellers")
    public ResponseEntity<UserProfileResponse> getMyProfile(Authentication authentication) {
        String email = extractEmail(authentication);
        return ResponseEntity.ok(userProfileService.getProfile(email));
    }

    @PutMapping("/personal")
    @Operation(summary = "Update personal info", description = "Persists name, phone, gender, emergency contact, and avatar to PostgreSQL")
    public ResponseEntity<UserProfileResponse> updatePersonalInfo(
        Authentication authentication,
        @Valid @RequestBody UpdatePersonalProfileRequest request
    ) {
        String email = extractEmail(authentication);
        return ResponseEntity.ok(userProfileService.updatePersonalInfo(email, request));
    }

    @PutMapping("/preferences")
    @Operation(summary = "Update travel preferences & saved travellers", description = "Persists seat/coach/boarding defaults and up to 6 saved travellers to PostgreSQL")
    public ResponseEntity<UserProfileResponse> updatePreferences(
        Authentication authentication,
        @Valid @RequestBody UpdateTravelPreferencesRequest request
    ) {
        String email = extractEmail(authentication);
        return ResponseEntity.ok(userProfileService.updatePreferences(email, request));
    }

    private String extractEmail(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new BadCredentialsException("Authentication required");
        }
        if (authentication.getPrincipal() instanceof User user) {
            return user.getEmail();
        }
        return authentication.getName();
    }
}
