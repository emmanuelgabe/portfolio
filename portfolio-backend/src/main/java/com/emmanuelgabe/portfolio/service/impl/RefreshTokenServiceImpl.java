package com.emmanuelgabe.portfolio.service.impl;

import com.emmanuelgabe.portfolio.entity.RefreshToken;
import com.emmanuelgabe.portfolio.entity.User;
import com.emmanuelgabe.portfolio.exception.InvalidTokenException;
import com.emmanuelgabe.portfolio.exception.RefreshTokenReuseException;
import com.emmanuelgabe.portfolio.repository.RefreshTokenRepository;
import com.emmanuelgabe.portfolio.repository.UserRepository;
import com.emmanuelgabe.portfolio.service.RefreshTokenService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Implementation of RefreshTokenService interface
 * Handles business logic for refresh token management
 */
@Slf4j
@Service
@Transactional
@RequiredArgsConstructor
public class RefreshTokenServiceImpl implements RefreshTokenService {

    private static final int LOGGED_TOKEN_PREFIX_LENGTH = 8;

    private final RefreshTokenRepository refreshTokenRepository;
    private final UserRepository userRepository;

    @Value("${app.jwt.refresh-token-expiration}")
    private long refreshTokenExpiration;

    @Value("${app.jwt.refresh-token-grace-period}")
    private long refreshTokenGracePeriod;

    @Override
    public RefreshToken createRefreshToken(User user) {
        log.debug("[CREATE_REFRESH_TOKEN] Creating refresh token - userId={}, username={}",
                user.getId(), user.getUsername());

        RefreshToken savedToken = refreshTokenRepository.save(buildToken(
                user, UUID.randomUUID(), LocalDateTime.now().plusSeconds(refreshTokenExpiration / 1000)));

        log.info("[CREATE_REFRESH_TOKEN] Refresh token created - userId={}, username={}, expiryDate={}",
                user.getId(), user.getUsername(), savedToken.getExpiryDate());

        return savedToken;
    }

    @Override
    @Transactional(readOnly = true)
    public RefreshToken findByToken(String token) {
        log.debug("[FIND_REFRESH_TOKEN] Finding refresh token - token={}...", abbreviate(token));

        return refreshTokenRepository.findByToken(token)
                .orElseThrow(() -> {
                    log.warn("[FIND_REFRESH_TOKEN] Refresh token not found - token={}...", abbreviate(token));
                    return new InvalidTokenException("Refresh token not found");
                });
    }

    /**
     * {@inheritDoc}
     *
     * <p>Invalid tokens do not roll back the transaction: the revocation of a stolen family must
     * be kept even though the refresh is rejected.</p>
     */
    @Override
    @Transactional(noRollbackFor = InvalidTokenException.class)
    public RefreshToken rotateToken(String token) {
        lockTokenOwner(token);
        RefreshToken current = findByToken(token);
        Long userId = current.getUser().getId();

        if (current.isExpired()) {
            log.warn("[ROTATE_TOKEN] Refresh token is expired - userId={}, expiryDate={}",
                    userId, current.getExpiryDate());
            refreshTokenRepository.delete(current);
            throw new InvalidTokenException("Refresh token was expired. Please make a new login request");
        }

        if (current.isRevoked()) {
            return resolveRevokedToken(current);
        }

        current.markRotated();
        refreshTokenRepository.save(current);
        RefreshToken successor = refreshTokenRepository.save(
                buildToken(current.getUser(), current.getFamilyId(), current.getExpiryDate()));

        log.info("[ROTATE_TOKEN] Refresh token rotated - userId={}, familyId={}, expiryDate={}",
                userId, current.getFamilyId(), current.getExpiryDate());

        return successor;
    }

    @Override
    public void revokeTokenFamily(String token) {
        log.debug("[REVOKE_TOKEN] Revoking refresh token family - token={}...", abbreviate(token));

        lockTokenOwner(token);
        RefreshToken refreshToken = findByToken(token);
        refreshTokenRepository.revokeFamily(refreshToken.getFamilyId());

        log.info("[REVOKE_TOKEN] Refresh token family revoked - userId={}, familyId={}",
                refreshToken.getUser().getId(), refreshToken.getFamilyId());
    }

    @Override
    public void revokeAllUserTokens(User user) {
        log.debug("[REVOKE_ALL_TOKENS] Revoking all tokens for user - userId={}, username={}",
                user.getId(), user.getUsername());

        userRepository.findByIdForUpdate(user.getId());
        refreshTokenRepository.revokeAllUserTokens(user);

        log.info("[REVOKE_ALL_TOKENS] All tokens revoked - userId={}, username={}",
                user.getId(), user.getUsername());
    }

    @Override
    public void deleteExpiredTokens() {
        log.debug("[CLEANUP_TOKENS] Deleting expired refresh tokens");

        refreshTokenRepository.deleteExpiredTokens(LocalDateTime.now());

        log.info("[CLEANUP_TOKENS] Expired tokens deleted");
    }

    /**
     * Handle a token that is already revoked: replaced recently, stolen, or belonging to a
     * session that is over.
     */
    private RefreshToken resolveRevokedToken(RefreshToken token) {
        Long userId = token.getUser().getId();
        RefreshToken active = refreshTokenRepository.findByFamilyIdAndRevokedFalse(token.getFamilyId())
                .orElse(null);

        if (token.getRotatedAt() == null || active == null) {
            log.warn("[ROTATE_TOKEN] Refresh token is revoked - userId={}, familyId={}",
                    userId, token.getFamilyId());
            throw new InvalidTokenException("Refresh token was revoked");
        }

        LocalDateTime graceEnd = token.getRotatedAt().plus(Duration.ofMillis(refreshTokenGracePeriod));
        if (LocalDateTime.now().isBefore(graceEnd)) {
            log.info("[ROTATE_TOKEN] Token replaced recently, returning the active one - userId={}, familyId={}",
                    userId, token.getFamilyId());
            return active;
        }

        log.warn("[ROTATE_TOKEN] Replaced token used again, revoking family - userId={}, familyId={}, rotatedAt={}",
                userId, token.getFamilyId(), token.getRotatedAt());
        refreshTokenRepository.revokeFamily(token.getFamilyId());
        throw new RefreshTokenReuseException(token.getUser().getUsername());
    }

    /**
     * Serialize the token changes of a user. Locking the token row would not be enough: a
     * revocation would miss a successor being inserted by a concurrent refresh.
     */
    private void lockTokenOwner(String token) {
        userRepository.findByRefreshTokenForUpdate(token);
    }

    private static RefreshToken buildToken(User user, UUID familyId, LocalDateTime expiryDate) {
        RefreshToken refreshToken = new RefreshToken();
        refreshToken.setUser(user);
        refreshToken.setToken(UUID.randomUUID().toString());
        refreshToken.setFamilyId(familyId);
        refreshToken.setExpiryDate(expiryDate);
        refreshToken.setRevoked(false);
        return refreshToken;
    }

    /**
     * Shorten a token for logging. The value comes from a client cookie, so it can be
     * shorter than the logged prefix.
     */
    private static String abbreviate(String token) {
        return token.substring(0, Math.min(token.length(), LOGGED_TOKEN_PREFIX_LENGTH));
    }
}
