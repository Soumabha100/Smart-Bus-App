package com.smartbus.admin;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.persistence.autoconfigure.EntityScan;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Arrays;
import java.util.Set;

/**
 * Isolated local-only entrypoint for One Go Bus Admin.
 * Scans only com.smartbus.admin and com.smartbus.catalog (excluding passenger auth, profile,
 * system telemetry, and AI assistant beans from the admin listener).
 */
@SpringBootConfiguration
@EnableAutoConfiguration
@ComponentScan(basePackages = {"com.smartbus.admin", "com.smartbus.catalog"})
@EntityScan(basePackages = {"com.smartbus.catalog.entity"})
@EnableJpaRepositories(basePackages = {"com.smartbus.catalog.repository"})
public class LocalAdminApplication {

    private static final Set<String> CLI_COMMANDS = Set.of(
        "migrate",
        "create-user",
        "reset-password",
        "set-role",
        "disable-user",
        "enable-user",
        "revoke-sessions",
        "list-users"
    );

    public static void main(String[] args) {
        SpringApplication app = new SpringApplication(LocalAdminApplication.class);
        boolean isCliMode = Arrays.stream(args)
            .map(arg -> arg.startsWith("--cli=") ? arg.substring(6) : arg)
            .anyMatch(CLI_COMMANDS::contains);
        if (isCliMode) {
            app.setWebApplicationType(WebApplicationType.NONE);
            System.setProperty("admin.cli.mode", "true");
        }
        app.run(args);
    }

    @Bean
    @ConditionalOnMissingBean(ObjectMapper.class)
    public ObjectMapper adminObjectMapper() {
        return new ObjectMapper()
            .findAndRegisterModules()
            .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);
    }

    @Bean
    public PasswordEncoder adminPasswordEncoder() {
        return new BCryptPasswordEncoder(12);
    }
}
