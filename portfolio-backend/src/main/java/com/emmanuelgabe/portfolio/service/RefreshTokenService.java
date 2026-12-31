package com.emmanuelgabe.portfolio.service;

import com.emmanuelgabe.portfolio.entity.RefreshToken;
import com.emmanuelgabe.portfolio.entity.User;
import com.emmanuelgabe.portfolio.exception.InvalidTokenException;
import com.emmanuelgabe.portfolio.exception.RefreshTokenReuseException;

/**
 * Service interface for Refresh Token operations
 * Provides business logic for token refresh mechanism
 */
public interface RefreshTokenService {

    /**
     * Create a new refresh token for a user, starting a new token family
     * @param user User to create token for
     * @return Created refresh token
     */
    RefreshToken createRefreshToken(User user);

    /**
     * Find refresh token by token string
     * @param token Token string to search for
     * @return Refresh token if found
     * @throws InvalidTokenException if no refresh token matches
     */
    RefreshToken findByToken(String token);

    /**
     * Replace a refresh token by a new one of the same family. The new token keeps the expiry
     * date of the replaced one, so a session never outlives the lifetime set at login.
     *
     * <p>A token replaced less than the grace period ago returns the active token of its family:
     * several tabs may refresh at once, and a response may be lost. After the grace period, its
     * use is treated as a theft and the whole family is revoked.</p>
     *
     * @param token Token string to replace
     * @return Active refresh token of the family
     * @throws InvalidTokenException if token is unknown, expired or revoked
     * @throws RefreshTokenReuseException if token was replaced before the grace period
     */
    RefreshToken rotateToken(String token);

    /**
     * Revoke a refresh token and all the tokens issued from the same login
     * @param token Any token of the family to revoke
     * @throws InvalidTokenException if no refresh token matches
     */
    void revokeTokenFamily(String token);

    /**
     * Revoke all refresh tokens for a user
     * @param user User to revoke tokens for
     */
    void revokeAllUserTokens(User user);

    /**
     * Delete all expired tokens (cleanup)
     */
    void deleteExpiredTokens();
}
