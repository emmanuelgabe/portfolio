package com.emmanuelgabe.portfolio.messaging.config;

import com.emmanuelgabe.portfolio.messaging.event.AuditEvent;
import com.emmanuelgabe.portfolio.messaging.event.AutoReplyEvent;
import com.emmanuelgabe.portfolio.messaging.event.ContactEmailEvent;
import com.emmanuelgabe.portfolio.messaging.event.HealthAlertEmailEvent;
import com.emmanuelgabe.portfolio.messaging.event.ImageProcessingEvent;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.support.converter.MessageConverter;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;

class RabbitMQConfigTest {

    private final MessageConverter converter =
            new RabbitMQConfig(new RabbitMQProperties()).jsonMessageConverter(JsonMapper.shared());

    // ========== Message Converter ==========

    @ParameterizedTest
    @ValueSource(classes = {
        AuditEvent.class,
        AutoReplyEvent.class,
        ContactEmailEvent.class,
        HealthAlertEmailEvent.class,
        ImageProcessingEvent.class
    })
    void should_restoreEvent_when_messageConverterCalledWithPublishedEvent(Class<?> eventType) throws Exception {
        // Arrange
        Object event = eventType.getDeclaredConstructor().newInstance();

        // Act
        Message message = converter.toMessage(event, new MessageProperties());
        Object restored = converter.fromMessage(message);

        // Assert
        assertThat(restored).isInstanceOf(eventType)
                .usingRecursiveComparison().isEqualTo(event);
    }
}
