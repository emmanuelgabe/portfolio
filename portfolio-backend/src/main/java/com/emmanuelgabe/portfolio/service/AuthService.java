package com.emmanuelgabe.portfolio.service;

import com.emmanuelgabe.portfolio.dto.AuthResponse;
import com.emmanuelgabe.portfolio.dto.ChangePasswordRequest;
import com.emmanuelgabe.portfolio.dto.LoginRequest;
import com.emmanuelgabe.portfolio.exception.InvalidTokenException;

/**
 * Service interface for Authentication operations
 * Provides business logic for user authentication and token management
 */
public interface AuthService {

    /**
     * Authenticate user with username and password
     * @param loginRequest Login credentials
     * @return Authentication response with tokens
     */
    AuthResponse login(LoginRequest loginRequest);

    /**
     * Refresh access token using refresh token.
     * Technical failures (e.g. database unavailable) propagate unchanged, so that clients
     * can tell them apart from a rejected token and keep their session.
     * @param refreshToken Refresh token
     * @return New authentication response with fresh tokens
     * @throws InvalidTokenException if the refresh token is unknown, revoked or expired
     */
    AuthResponse refreshToken(String refreshToken);

    /**
     * Logout user by revoking refresh token
     * @param refreshToken Refresh token to revoke
     */
    void logout(String refreshToken);

    /**
     * Change user password
     * @param username Username
     * @param changePasswordRequest Password change request
     */
    void changePassword(String username, ChangePasswordRequest changePasswordRequest);
}
