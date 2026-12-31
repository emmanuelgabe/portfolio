package com.emmanuelgabe.portfolio.scheduler;

import com.emmanuelgabe.portfolio.service.RefreshTokenService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;

@ExtendWith(MockitoExtension.class)
class RefreshTokenCleanupSchedulerTest {

    @Mock
    private RefreshTokenService refreshTokenService;

    @InjectMocks
    private RefreshTokenCleanupScheduler scheduler;

    @Test
    void should_deleteExpiredTokens_when_deleteExpiredTokensCalled() {
        // Act
        scheduler.deleteExpiredTokens();

        // Assert
        verify(refreshTokenService).deleteExpiredTokens();
    }

    @Test
    void should_notThrow_when_deleteExpiredTokensCalledWithDatabaseError() {
        // Arrange
        doThrow(new RuntimeException("DB error")).when(refreshTokenService).deleteExpiredTokens();

        // Act & Assert
        assertThatCode(() -> scheduler.deleteExpiredTokens()).doesNotThrowAnyException();
    }
}
