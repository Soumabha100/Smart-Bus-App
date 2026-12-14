package com.smartbus.admin.auth;

import java.util.UUID;

public record AdminPrincipal(
    UUID userId,
    String username,
    String displayName,
    AdminRole role,
    String jtiDigest,
    String installationId
) {}
