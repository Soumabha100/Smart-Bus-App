package com.smartbus.admin.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

@Component
@ConfigurationProperties(prefix = "admin.local")
public class LocalAdminProperties {

    private boolean enabled = false;
    private String installationId = "local-dev-default";
    private String jwtSecret = "";
    private long tokenExpirationSeconds = 3600;
    private long reauthTtlSeconds = 300;
    private boolean allowInsecureTestHttp = false;
    private final DbProperties db = new DbProperties();

    public boolean isEnabled() {
        return enabled;
    }

    public void setEnabled(boolean enabled) {
        this.enabled = enabled;
    }

    public String getInstallationId() {
        return installationId;
    }

    public void setInstallationId(String installationId) {
        this.installationId = installationId;
    }

    public String getJwtSecret() {
        return jwtSecret;
    }

    public void setJwtSecret(String jwtSecret) {
        this.jwtSecret = jwtSecret;
    }

    public long getTokenExpirationSeconds() {
        return tokenExpirationSeconds;
    }

    public void setTokenExpirationSeconds(long tokenExpirationSeconds) {
        this.tokenExpirationSeconds = tokenExpirationSeconds;
    }

    public long getReauthTtlSeconds() {
        return reauthTtlSeconds;
    }

    public void setReauthTtlSeconds(long reauthTtlSeconds) {
        this.reauthTtlSeconds = reauthTtlSeconds;
    }

    public boolean isAllowInsecureTestHttp() {
        return allowInsecureTestHttp;
    }

    public void setAllowInsecureTestHttp(boolean allowInsecureTestHttp) {
        this.allowInsecureTestHttp = allowInsecureTestHttp;
    }

    public DbProperties getDb() {
        return db;
    }

    public static class DbProperties {
        private String targetMode = "LOCAL_DISPOSABLE";
        private String allowedHost = "127.0.0.1";
        private String allowedName = "smartbus_dev";
        private String displayLabel = "";

        public String getTargetMode() {
            return targetMode;
        }

        public void setTargetMode(String targetMode) {
            this.targetMode = targetMode;
        }

        public String getAllowedHost() {
            return allowedHost;
        }

        public void setAllowedHost(String allowedHost) {
            this.allowedHost = allowedHost;
        }

        public String getAllowedName() {
            return allowedName;
        }

        public void setAllowedName(String allowedName) {
            this.allowedName = allowedName;
        }

        public String getDisplayLabel() {
            return displayLabel;
        }

        public void setDisplayLabel(String displayLabel) {
            this.displayLabel = displayLabel;
        }

        public String resolvedSafeTargetLabel() {
            if ("NEON_SHARED_DEV".equalsIgnoreCase(targetMode)) {
                return displayLabel != null && !displayLabel.isBlank()
                    ? displayLabel
                    : "Neon · shared dev";
            }
            return displayLabel != null && !displayLabel.isBlank()
                ? displayLabel
                : "Local development";
        }
    }
}
