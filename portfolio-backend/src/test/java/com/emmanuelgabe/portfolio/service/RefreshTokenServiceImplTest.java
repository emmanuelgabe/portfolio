package com.emmanuelgabe.portfolio.service;

import com.emmanuelgabe.portfolio.entity.RefreshToken;
import com.emmanuelgabe.portfolio.entity.User;
import com.emmanuelgabe.portfolio.entity.UserRole;
import com.emmanuelgabe.portfolio.exception.InvalidTokenException;
import com.emmanuelgabe.portfolio.exception.RefreshTokenReuseException;
import com.emmanuelgabe.portfolio.repository.RefreshTokenRepository;
import com.emmanuelgabe.portfolio.repository.UserRepository;
import com.emmanuelgabe.portfolio.service.impl.RefreshTokenServiceImpl;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDateTime;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class RefreshTokenServiceImplTest {

    private static final UUID FAMILY_ID = UUID.fromString("8f1f3c52-6a55-4b0c-9f4e-1d2f0c7f9a11");

    @Mock
    private RefreshTokenRepository refreshTokenRepository;

    @Mock
    private UserRepository userRepository;

    @InjectMocks
    private RefreshTokenServiceImpl refreshTokenService;

    private User testUser;
    private RefreshToken testRefreshToken;

    @BeforeEach
    void setUp() {
        // Set refresh token expiration via reflection (7 days in milliseconds)
        ReflectionTestUtils.setField(refreshTokenService, "refreshTokenExpiration", 604800000L);
        ReflectionTestUtils.setField(refreshTokenService, "refreshTokenGracePeriod", 60000L);

        // Setup test user
        testUser = new User();
        testUser.setId(1L);
        testUser.setUsername("admin");
        testUser.setEmail("admin@example.com");
        testUser.setPassword("$2a$10$encodedPassword");
        testUser.setRole(UserRole.ROLE_ADMIN);
        testUser.setEnabled(true);
        testUser.setCreatedAt(LocalDateTime.now());
        testUser.setUpdatedAt(LocalDateTime.now());

        // Setup test refresh token
        testRefreshToken = new RefreshToken();
        testRefreshToken.setId(1L);
        testRefreshToken.setToken("refresh-token-uuid");
        testRefreshToken.setUser(testUser);
        testRefreshToken.setExpiryDate(LocalDateTime.now().plusDays(7));
        testRefreshToken.setRevoked(false);
        testRefreshToken.setFamilyId(FAMILY_ID);
        testRefreshToken.setCreatedAt(LocalDateTime.now());
    }

    @Test
    void should_createToken_when_createRefreshTokenCalledWithValidUser() {
        // Arrange
        when(refreshTokenRepository.save(any(RefreshToken.class)))
                .thenReturn(testRefreshToken);

        // Act
        RefreshToken result = refreshTokenService.createRefreshToken(testUser);

        // Assert
        assertThat(result).isNotNull();
        assertThat(result.getUser()).isEqualTo(testUser);
        assertThat(result.isRevoked()).isFalse();

        ArgumentCaptor<RefreshToken> tokenCaptor = ArgumentCaptor.forClass(RefreshToken.class);
        verify(refreshTokenRepository, times(1)).save(tokenCaptor.capture());

        RefreshToken savedToken = tokenCaptor.getValue();
        assertThat(savedToken.getUser()).isEqualTo(testUser);
        assertThat(savedToken.getToken()).isNotNull();
        assertThat(savedToken.getFamilyId()).isNotNull();
        assertThat(savedToken.isRevoked()).isFalse();
        assertThat(savedToken.getExpiryDate()).isAfter(LocalDateTime.now());
    }

    @Test
    void should_returnToken_when_findByTokenCalledWithExistingToken() {
        // Arrange
        when(refreshTokenRepository.findByToken("refresh-token-uuid"))
                .thenReturn(Optional.of(testRefreshToken));

        // Act
        RefreshToken result = refreshTokenService.findByToken("refresh-token-uuid");

        // Assert
        assertThat(result).isNotNull();
        assertThat(result.getToken()).isEqualTo("refresh-token-uuid");
        assertThat(result.getUser()).isEqualTo(testUser);

        verify(refreshTokenRepository, times(1)).findByToken("refresh-token-uuid");
    }

    @Test
    void should_throwException_when_findByTokenCalledWithNonExistentToken() {
        // Arrange
        when(refreshTokenRepository.findByToken("non-existent-token"))
                .thenReturn(Optional.empty());

        // Act & Assert
        assertThatThrownBy(() -> refreshTokenService.findByToken("non-existent-token"))
                .isInstanceOf(InvalidTokenException.class)
                .hasMessage("Refresh token not found");

        verify(refreshTokenRepository, times(1)).findByToken("non-existent-token");
    }

    @Test
    void should_throwInvalidTokenException_when_findByTokenCalledWithTokenShorterThanLoggedPrefix() {
        // Arrange
        when(refreshTokenRepository.findByToken("abc")).thenReturn(Optional.empty());

        // Act & Assert
        assertThatThrownBy(() -> refreshTokenService.findByToken("abc"))
                .isInstanceOf(InvalidTokenException.class)
                .hasMessage("Refresh token not found");
    }

    // ========== Rotation ==========

    @Test
    void should_replaceToken_when_rotateTokenCalledWithActiveToken() {
        // Arrange
        when(refreshTokenRepository.findByToken("refresh-token-uuid"))
                .thenReturn(Optional.of(testRefreshToken));
        when(refreshTokenRepository.save(any(RefreshToken.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        // Act
        RefreshToken result = refreshTokenService.rotateToken("refresh-token-uuid");

        // Assert
        assertThat(result.getToken()).isNotEqualTo("refresh-token-uuid");
        assertThat(result.isRevoked()).isFalse();
        assertThat(result.getRotatedAt()).isNull();
        assertThat(result.getUser()).isEqualTo(testUser);
        assertThat(result.getFamilyId()).isEqualTo(FAMILY_ID);
        assertThat(result.getExpiryDate()).isEqualTo(testRefreshToken.getExpiryDate());

        assertThat(testRefreshToken.isRevoked()).isTrue();
        assertThat(testRefreshToken.getRotatedAt()).isNotNull();
        verify(refreshTokenRepository).save(testRefreshToken);
    }

    @Test
    void should_lockOwnerBeforeReadingToken_when_rotateTokenCalledWithActiveToken() {
        // Arrange
        when(refreshTokenRepository.findByToken("refresh-token-uuid"))
                .thenReturn(Optional.of(testRefreshToken));

        // Act
        refreshTokenService.rotateToken("refresh-token-uuid");

        // Assert
        InOrder inOrder = inOrder(userRepository, refreshTokenRepository);
        inOrder.verify(userRepository).findByRefreshTokenForUpdate("refresh-token-uuid");
        inOrder.verify(refreshTokenRepository).findByToken("refresh-token-uuid");
    }

    @Test
    void should_returnActiveToken_when_rotateTokenCalledWithTokenReplacedWithinGracePeriod() {
        // Arrange
        RefreshToken activeToken = new RefreshToken();
        activeToken.setToken("active-token-uuid");
        testRefreshToken.setRevoked(true);
        testRefreshToken.setRotatedAt(LocalDateTime.now().minusSeconds(30));
        when(refreshTokenRepository.findByToken("refresh-token-uuid"))
                .thenReturn(Optional.of(testRefreshToken));
        when(refreshTokenRepository.findByFamilyIdAndRevokedFalse(FAMILY_ID))
                .thenReturn(Optional.of(activeToken));

        // Act
        RefreshToken result = refreshTokenService.rotateToken("refresh-token-uuid");

        // Assert
        assertThat(result).isSameAs(activeToken);
        verify(refreshTokenRepository, never()).save(any(RefreshToken.class));
        verify(refreshTokenRepository, never()).revokeFamily(any(UUID.class));
    }

    @Test
    void should_revokeFamily_when_rotateTokenCalledWithTokenReplacedBeforeGracePeriod() {
        // Arrange
        testRefreshToken.setRevoked(true);
        testRefreshToken.setRotatedAt(LocalDateTime.now().minusSeconds(61));
        when(refreshTokenRepository.findByToken("refresh-token-uuid"))
                .thenReturn(Optional.of(testRefreshToken));
        when(refreshTokenRepository.findByFamilyIdAndRevokedFalse(FAMILY_ID))
                .thenReturn(Optional.of(new RefreshToken()));

        // Act & Assert
        assertThatThrownBy(() -> refreshTokenService.rotateToken("refresh-token-uuid"))
                .isInstanceOfSatisfying(RefreshTokenReuseException.class,
                        ex -> assertThat(ex.getUsername()).isEqualTo("admin"));

        verify(refreshTokenRepository).revokeFamily(FAMILY_ID);
        verify(refreshTokenRepository, never()).save(any(RefreshToken.class));
    }

    @Test
    void should_throwException_when_rotateTokenCalledWithReplacedTokenOfRevokedFamily() {
        // Arrange
        testRefreshToken.setRevoked(true);
        testRefreshToken.setRotatedAt(LocalDateTime.now().minusSeconds(30));
        when(refreshTokenRepository.findByToken("refresh-token-uuid"))
                .thenReturn(Optional.of(testRefreshToken));
        when(refreshTokenRepository.findByFamilyIdAndRevokedFalse(FAMILY_ID))
                .thenReturn(Optional.empty());

        // Act & Assert
        assertThatThrownBy(() -> refreshTokenService.rotateToken("refresh-token-uuid"))
                .isExactlyInstanceOf(InvalidTokenException.class)
                .hasMessage("Refresh token was revoked");
    }

    @Test
    void should_throwException_when_rotateTokenCalledWithRevokedToken() {
        // Arrange
        testRefreshToken.setRevoked(true);
        when(refreshTokenRepository.findByToken("refresh-token-uuid"))
                .thenReturn(Optional.of(testRefreshToken));

        // Act & Assert
        assertThatThrownBy(() -> refreshTokenService.rotateToken("refresh-token-uuid"))
                .isExactlyInstanceOf(InvalidTokenException.class)
                .hasMessage("Refresh token was revoked");
    }

    @Test
    void should_deleteToken_when_rotateTokenCalledWithExpiredToken() {
        // Arrange
        testRefreshToken.setExpiryDate(LocalDateTime.now().minusDays(1));
        when(refreshTokenRepository.findByToken("refresh-token-uuid"))
                .thenReturn(Optional.of(testRefreshToken));

        // Act & Assert
        assertThatThrownBy(() -> refreshTokenService.rotateToken("refresh-token-uuid"))
                .isInstanceOf(InvalidTokenException.class)
                .hasMessage("Refresh token was expired. Please make a new login request");

        verify(refreshTokenRepository, times(1)).delete(testRefreshToken);
        verify(refreshTokenRepository, never()).save(any(RefreshToken.class));
    }

    @Test
    void should_throwException_when_rotateTokenCalledWithUnknownToken() {
        // Arrange
        when(refreshTokenRepository.findByToken("non-existent-token")).thenReturn(Optional.empty());

        // Act & Assert
        assertThatThrownBy(() -> refreshTokenService.rotateToken("non-existent-token"))
                .isInstanceOf(InvalidTokenException.class)
                .hasMessage("Refresh token not found");
    }

    // ========== Revocation and cleanup ==========

    @Test
    void should_revokeFamily_when_revokeTokenFamilyCalledWithValidToken() {
        // Arrange
        when(refreshTokenRepository.findByToken("refresh-token-uuid"))
                .thenReturn(Optional.of(testRefreshToken));

        // Act
        refreshTokenService.revokeTokenFamily("refresh-token-uuid");

        // Assert
        InOrder inOrder = inOrder(userRepository, refreshTokenRepository);
        inOrder.verify(userRepository).findByRefreshTokenForUpdate("refresh-token-uuid");
        inOrder.verify(refreshTokenRepository).revokeFamily(FAMILY_ID);
    }

    @Test
    void should_throwException_when_revokeTokenFamilyCalledWithNonExistentToken() {
        // Arrange
        when(refreshTokenRepository.findByToken("non-existent-token"))
                .thenReturn(Optional.empty());

        // Act & Assert
        assertThatThrownBy(() -> refreshTokenService.revokeTokenFamily("non-existent-token"))
                .isInstanceOf(InvalidTokenException.class)
                .hasMessage("Refresh token not found");

        verify(refreshTokenRepository, never()).revokeFamily(any(UUID.class));
    }

    @Test
    void should_revokeAllTokens_when_revokeAllUserTokensCalledWithValidUser() {
        // Act
        refreshTokenService.revokeAllUserTokens(testUser);

        // Assert
        InOrder inOrder = inOrder(userRepository, refreshTokenRepository);
        inOrder.verify(userRepository).findByIdForUpdate(1L);
        inOrder.verify(refreshTokenRepository).revokeAllUserTokens(testUser);
    }

    @Test
    void should_deleteExpiredTokens_when_deleteExpiredTokensCalled() {
        // Act
        refreshTokenService.deleteExpiredTokens();

        // Assert
        ArgumentCaptor<LocalDateTime> dateCaptor = ArgumentCaptor.forClass(LocalDateTime.class);
        verify(refreshTokenRepository, times(1)).deleteExpiredTokens(dateCaptor.capture());

        LocalDateTime capturedDate = dateCaptor.getValue();
        assertThat(capturedDate).isBefore(LocalDateTime.now().plusSeconds(1));
        assertThat(capturedDate).isAfter(LocalDateTime.now().minusSeconds(1));
    }
}
