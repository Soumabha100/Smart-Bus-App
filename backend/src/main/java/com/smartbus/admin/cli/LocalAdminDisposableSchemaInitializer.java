package com.smartbus.admin.cli;

import jakarta.annotation.PostConstruct;
import org.flywaydb.core.Flyway;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.BeansException;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.beans.factory.config.BeanFactoryPostProcessor;
import org.springframework.beans.factory.config.ConfigurableListableBeanFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.net.URI;
import java.util.Arrays;

/**
 * Ensures a brand-new LOCAL_DISPOSABLE PostgreSQL database has the public catalog schema (V1-V9)
 * before Hibernate validates JPA mappings, so running ./start-admin.sh on a fresh machine works
 * immediately with zero manual SQL commands. Never activates on NEON_SHARED_DEV or public builds.
 */
@Component("localAdminDisposableSchemaInitializer")
@ConditionalOnProperty(name = "admin.local.db.target-mode", havingValue = "LOCAL_DISPOSABLE", matchIfMissing = true)
public class LocalAdminDisposableSchemaInitializer {

    private static final Logger log = LoggerFactory.getLogger(LocalAdminDisposableSchemaInitializer.class);

    private final DataSource dataSource;
    private final Environment env;

    public LocalAdminDisposableSchemaInitializer(DataSource dataSource, Environment env) {
        this.dataSource = dataSource;
        this.env = env;
    }

    @PostConstruct
    public void initializeIfEmpty() {
        boolean isTestProfile = Arrays.stream(env.getActiveProfiles())
            .anyMatch("local-admin-test"::equalsIgnoreCase);
        if (isTestProfile) {
            return;
        }

        String url = env.getProperty("spring.datasource.url", "");
        if (!url.startsWith("jdbc:postgresql://")) {
            return;
        }
        String host = URI.create(url.substring("jdbc:".length())).getHost();
        if (host == null || (!"127.0.0.1".equals(host) && !"localhost".equalsIgnoreCase(host) && !"::1".equals(host))) {
            return;
        }

        JdbcTemplate jdbc = new JdbcTemplate(dataSource);
        Boolean busRoutesExists = jdbc.queryForObject(
            "SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'bus_routes')",
            Boolean.class
        );
        if (Boolean.TRUE.equals(busRoutesExists)) {
            return;
        }

        log.info("Empty LOCAL_DISPOSABLE PostgreSQL database detected — applying public catalog migrations (V1-V9)...");
        Flyway.configure()
            .dataSource(dataSource)
            .schemas("public")
            .defaultSchema("public")
            .locations("classpath:db/migration")
            .baselineOnMigrate(true)
            .load()
            .migrate();
        log.info("Public catalog schema seeded successfully into LOCAL_DISPOSABLE PostgreSQL.");
    }

    @Bean
    public static BeanFactoryPostProcessor ensureEntityManagerFactoryDependsOnDisposableSeeder() {
        return (ConfigurableListableBeanFactory beanFactory) -> {
            if (beanFactory.containsBeanDefinition("entityManagerFactory")
                && beanFactory.containsBeanDefinition("localAdminDisposableSchemaInitializer")) {
                BeanDefinition emf = beanFactory.getBeanDefinition("entityManagerFactory");
                String[] existing = emf.getDependsOn();
                if (existing == null || existing.length == 0) {
                    emf.setDependsOn("localAdminDisposableSchemaInitializer");
                } else {
                    String[] updated = Arrays.copyOf(existing, existing.length + 1);
                    updated[existing.length] = "localAdminDisposableSchemaInitializer";
                    emf.setDependsOn(updated);
                }
            }
        };
    }

    public static void ensureNotCalledDirectly() throws BeansException {
        // intentionally unused marker
    }
}
