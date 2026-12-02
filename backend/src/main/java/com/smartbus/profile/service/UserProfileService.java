package com.smartbus.profile.service;

import com.smartbus.auth.entity.User;
import com.smartbus.auth.repository.UserRepository;
import com.smartbus.common.exception.InvalidCredentialsException;
import com.smartbus.profile.dto.SavedTravellerDto;
import com.smartbus.profile.dto.UpdatePersonalProfileRequest;
import com.smartbus.profile.dto.UpdateTravelPreferencesRequest;
import com.smartbus.profile.dto.UserProfileResponse;
import com.smartbus.profile.entity.SavedTraveller;
import com.smartbus.profile.repository.SavedTravellerRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.stream.IntStream;

@Service
public class UserProfileService {

    private final UserRepository userRepository;
    private final SavedTravellerRepository savedTravellerRepository;

    public UserProfileService(
        UserRepository userRepository,
        SavedTravellerRepository savedTravellerRepository
    ) {
        this.userRepository = userRepository;
        this.savedTravellerRepository = savedTravellerRepository;
    }

    @Transactional(readOnly = true)
    public UserProfileResponse getProfile(String email) {
        User user = requireUser(email);
        List<SavedTravellerDto> travellers = savedTravellerRepository
            .findByUserIdOrderBySortOrderAscCreatedAtAsc(user.getId())
            .stream()
            .map(SavedTravellerDto::fromEntity)
            .toList();
        return UserProfileResponse.from(user, travellers);
    }

    @Transactional
    public UserProfileResponse updatePersonalInfo(String email, UpdatePersonalProfileRequest request) {
        User user = requireUser(email);
        String trimmedName = request.fullName().trim();
        int spaceIdx = trimmedName.indexOf(' ');
        if (spaceIdx > 0) {
            user.setFirstName(trimmedName.substring(0, spaceIdx).trim());
            user.setLastName(trimmedName.substring(spaceIdx + 1).trim());
        } else {
            user.setFirstName(trimmedName);
            user.setLastName("");
        }

        user.setPhone(request.phone().trim());
        user.setGender(trimToNull(request.gender()));
        user.setEmergencyContactName(trimToNull(request.emergencyContactName()));
        user.setEmergencyContactPhone(trimToNull(request.emergencyContactPhone()));
        if (request.avatarUrl() != null && !request.avatarUrl().isBlank()) {
            user.setAvatarUrl(request.avatarUrl().trim());
        }

        User savedUser = userRepository.save(user);
        List<SavedTravellerDto> travellers = savedTravellerRepository
            .findByUserIdOrderBySortOrderAscCreatedAtAsc(savedUser.getId())
            .stream()
            .map(SavedTravellerDto::fromEntity)
            .toList();
        return UserProfileResponse.from(savedUser, travellers);
    }

    @Transactional
    public UserProfileResponse updatePreferences(String email, UpdateTravelPreferencesRequest request) {
        User user = requireUser(email);
        user.setSeatPreference(request.seatPreference().trim());
        user.setCoachPreference(request.coachPreference().trim());
        user.setPreferredBoardingHub(request.preferredBoardingHub().trim());
        User savedUser = userRepository.save(user);

        savedTravellerRepository.deleteByUserId(savedUser.getId());
        savedTravellerRepository.flush();

        List<SavedTravellerDto> incoming = request.savedTravellers();
        List<SavedTraveller> entities = IntStream.range(0, incoming.size())
            .mapToObj(i -> {
                SavedTravellerDto dto = incoming.get(i);
                return new SavedTraveller(
                    savedUser.getId(),
                    dto.fullName().trim(),
                    dto.age(),
                    dto.gender().trim().toLowerCase(),
                    i
                );
            })
            .toList();

        List<SavedTravellerDto> persisted = entities.isEmpty()
            ? List.of()
            : savedTravellerRepository.saveAll(entities).stream()
                .map(SavedTravellerDto::fromEntity)
                .toList();

        return UserProfileResponse.from(savedUser, persisted);
    }

    private User requireUser(String email) {
        if (email == null || email.isBlank()) {
            throw new InvalidCredentialsException("Authenticated user not found");
        }
        return userRepository.findByEmail(email.trim().toLowerCase())
            .orElseThrow(() -> new InvalidCredentialsException("Authenticated user not found"));
    }

    private String trimToNull(String raw) {
        if (raw == null) return null;
        String trimmed = raw.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
