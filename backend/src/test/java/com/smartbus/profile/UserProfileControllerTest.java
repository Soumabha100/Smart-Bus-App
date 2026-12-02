package com.smartbus.profile;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartbus.auth.entity.Role;
import com.smartbus.auth.entity.User;
import com.smartbus.auth.jwt.JwtAuthenticationFilter;
import com.smartbus.auth.jwt.JwtTokenProvider;
import com.smartbus.common.exception.GlobalExceptionHandler;
import com.smartbus.config.SecurityConfig;
import com.smartbus.profile.controller.UserProfileController;
import com.smartbus.profile.dto.SavedTravellerDto;
import com.smartbus.profile.dto.UpdatePersonalProfileRequest;
import com.smartbus.profile.dto.UpdateTravelPreferencesRequest;
import com.smartbus.profile.dto.UserProfileResponse;
import com.smartbus.profile.service.UserProfileService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(UserProfileController.class)
@Import({SecurityConfig.class, JwtAuthenticationFilter.class, JwtTokenProvider.class, GlobalExceptionHandler.class})
class UserProfileControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtTokenProvider jwtTokenProvider;

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    @MockitoBean
    private UserProfileService userProfileService;

    private String issueTestToken(String email) {
        User user = new User("Soumabha", "Majumder", email, "9830124567", "hash", Role.PASSENGER);
        user.setId(UUID.randomUUID());
        return jwtTokenProvider.generateToken(user);
    }

    @Test
    @DisplayName("GET /api/v1/users/me returns profile and saved travellers when authenticated via Bearer JWT")
    void shouldGetProfileWhenAuthenticated() throws Exception {
        String email = "soumabha@example.com";
        String token = issueTestToken(email);

        UserProfileResponse response = new UserProfileResponse(
            UUID.randomUUID(),
            "Soumabha",
            "Majumder",
            email,
            "9830124567",
            Role.PASSENGER,
            LocalDateTime.now(),
            "Male",
            "Priya Sen",
            "+91 98309 87654",
            null,
            "lower_window",
            "ac-sleeper",
            "Esplanade / Dharmatala",
            List.of(new SavedTravellerDto("t-1", "Ananya Sen", 26, "female"))
        );

        given(userProfileService.getProfile(email)).willReturn(response);

        mockMvc.perform(get("/api/v1/users/me")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.email").value(email))
            .andExpect(jsonPath("$.coachPreference").value("ac-sleeper"))
            .andExpect(jsonPath("$.savedTravellers[0].fullName").value("Ananya Sen"))
            .andExpect(jsonPath("$.savedTravellers[0].age").value(26));
    }

    @Test
    @DisplayName("GET /api/v1/users/me rejects unauthenticated requests")
    void shouldRejectUnauthenticatedRequest() throws Exception {
        mockMvc.perform(get("/api/v1/users/me"))
            .andExpect(status().is4xxClientError());
    }

    @Test
    @DisplayName("PUT /api/v1/users/me/preferences persists valid preferences and up to 6 travellers")
    void shouldUpdatePreferences() throws Exception {
        String email = "soumabha@example.com";
        String token = issueTestToken(email);

        UpdateTravelPreferencesRequest request = new UpdateTravelPreferencesRequest(
            "upper_sleeper",
            "ac-sleeper",
            "Karunamoyee (Salt Lake)",
            List.of(
                new SavedTravellerDto(null, "Ananya Sen", 26, "female"),
                new SavedTravellerDto(null, "Ritwik Das", 28, "male")
            )
        );

        UserProfileResponse response = new UserProfileResponse(
            UUID.randomUUID(),
            "Soumabha",
            "Majumder",
            email,
            "9830124567",
            Role.PASSENGER,
            LocalDateTime.now(),
            "Male",
            null,
            null,
            null,
            "upper_sleeper",
            "ac-sleeper",
            "Karunamoyee (Salt Lake)",
            List.of(
                new SavedTravellerDto("id-1", "Ananya Sen", 26, "female"),
                new SavedTravellerDto("id-2", "Ritwik Das", 28, "male")
            )
        );

        given(userProfileService.updatePreferences(eq(email), any(UpdateTravelPreferencesRequest.class)))
            .willReturn(response);

        mockMvc.perform(put("/api/v1/users/me/preferences")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.seatPreference").value("upper_sleeper"))
            .andExpect(jsonPath("$.preferredBoardingHub").value("Karunamoyee (Salt Lake)"))
            .andExpect(jsonPath("$.savedTravellers.length()").value(2));
    }

    @Test
    @DisplayName("PUT /api/v1/users/me/preferences returns 400 when more than 6 travellers submitted")
    void shouldRejectMoreThanSixTravellers() throws Exception {
        String token = issueTestToken("soumabha@example.com");

        List<SavedTravellerDto> sevenTravellers = List.of(
            new SavedTravellerDto(null, "Person One", 21, "male"),
            new SavedTravellerDto(null, "Person Two", 22, "female"),
            new SavedTravellerDto(null, "Person Three", 23, "male"),
            new SavedTravellerDto(null, "Person Four", 24, "female"),
            new SavedTravellerDto(null, "Person Five", 25, "male"),
            new SavedTravellerDto(null, "Person Six", 26, "female"),
            new SavedTravellerDto(null, "Person Seven", 27, "other")
        );

        UpdateTravelPreferencesRequest request = new UpdateTravelPreferencesRequest(
            "lower_window",
            "any",
            "Esplanade / Dharmatala",
            sevenTravellers
        );

        mockMvc.perform(put("/api/v1/users/me/preferences")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.validationErrors.savedTravellers").exists());
    }

    @Test
    @DisplayName("PUT /api/v1/users/me/personal updates personal details")
    void shouldUpdatePersonalInfo() throws Exception {
        String email = "soumabha@example.com";
        String token = issueTestToken(email);

        UpdatePersonalProfileRequest request = new UpdatePersonalProfileRequest(
            "Soumabha Majumder",
            "08420360166",
            "Male",
            "Priya Sen",
            "+91 98309 87654",
            null
        );

        UserProfileResponse response = new UserProfileResponse(
            UUID.randomUUID(),
            "Soumabha",
            "Majumder",
            email,
            "08420360166",
            Role.PASSENGER,
            LocalDateTime.now(),
            "Male",
            "Priya Sen",
            "+91 98309 87654",
            null,
            "lower_window",
            "any",
            "Any Boarding Point",
            List.of()
        );

        given(userProfileService.updatePersonalInfo(eq(email), any(UpdatePersonalProfileRequest.class)))
            .willReturn(response);

        mockMvc.perform(put("/api/v1/users/me/personal")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.phone").value("08420360166"))
            .andExpect(jsonPath("$.emergencyContactName").value("Priya Sen"));
    }
}
