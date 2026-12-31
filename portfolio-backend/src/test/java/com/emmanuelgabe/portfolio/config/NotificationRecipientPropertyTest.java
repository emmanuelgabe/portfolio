package com.emmanuelgabe.portfolio.config;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import static org.assertj.core.api.Assertions.assertThat;

class NotificationRecipientPropertyTest {

    private static final String PROPERTY = "app.notification.recipient-email";

    private final ApplicationContextRunner contextRunner = new ApplicationContextRunner()
            .withInitializer(new ConfigDataApplicationContextInitializer())
            .withPropertyValues("MAIL_USERNAME=smtp@example.com");

    // ========== Recipient Resolution Tests ==========

    @Test
    void should_useSmtpAccount_when_recipientResolvedWithoutOverride() {
        // Arrange / Act / Assert
        contextRunner.run(context ->
                assertThat(context.getEnvironment().getProperty(PROPERTY)).isEqualTo("smtp@example.com"));
    }

    @Test
    void should_useConfiguredMailbox_when_recipientResolvedWithOverride() {
        // Arrange / Act / Assert
        contextRunner.withPropertyValues("NOTIFICATION_RECIPIENT_EMAIL=owner@example.com").run(context ->
                assertThat(context.getEnvironment().getProperty(PROPERTY)).isEqualTo("owner@example.com"));
    }
}
