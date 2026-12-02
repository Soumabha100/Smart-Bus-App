package com.smartbus.profile.repository;

import com.smartbus.profile.entity.SavedTraveller;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface SavedTravellerRepository extends JpaRepository<SavedTraveller, UUID> {
    List<SavedTraveller> findByUserIdOrderBySortOrderAscCreatedAtAsc(UUID userId);
    void deleteByUserId(UUID userId);
}
