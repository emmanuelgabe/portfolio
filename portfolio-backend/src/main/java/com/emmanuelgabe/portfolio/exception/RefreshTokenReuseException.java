package com.emmanuelgabe.portfolio.exception;

import lombok.Getter;

/**
 * Exception thrown when a refresh token is used again after its replacement, which means that
 * it was probably stolen
 */
@Getter
public class RefreshTokenReuseException extends InvalidTokenException {

    private final String username;

    public RefreshTokenReuseException(String username) {
        super("Refresh token was already used");
        this.username = username;
    }
}
