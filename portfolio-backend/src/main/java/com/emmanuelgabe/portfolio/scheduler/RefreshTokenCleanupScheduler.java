package com.emmanuelgabe.portfolio.scheduler;

import com.emmanuelgabe.portfolio.service.RefreshTokenService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Cleanup scheduler for expired refresh tokens.
 * Replaced tokens are kept until they expire, because they are needed to detect their reuse.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class RefreshTokenCleanupScheduler {

    private final RefreshTokenService refreshTokenService;

    /**
     * Deletes expired refresh tokens.
     * Runs daily at 3:45 AM (configurable via {@code auth.refresh-token-cleanup.cron}).
     */
    @Scheduled(cron = "${auth.refresh-token-cleanup.cron:0 45 3 * * ?}")
    public void deleteExpiredTokens() {
        try {
            refreshTokenService.deleteExpiredTokens();
        } catch (Exception e) {
            log.error("[CLEANUP_TOKENS] Refresh token cleanup failed - error={}", e.getMessage(), e);
        }
    }
}
