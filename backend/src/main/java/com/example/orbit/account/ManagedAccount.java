package com.example.orbit.account;

import java.time.Instant;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Version;
import org.springframework.data.jpa.repository.JpaRepository;

@Entity
class ManagedAccount {
    @Id Long id;
    @Version Integer version;
    String provider;
    String email;
    String displayName;
    String country;
    String recoveryEmail;
    String phone;
    String memo;
    boolean allowNew = true;
    String accountStatus = "unverified";
    Instant checkedAt;
    String checkedProfileId;
    Instant archivedAt;
    Instant updatedAt;
}

interface ManagedAccounts extends JpaRepository<ManagedAccount, Long> {}
