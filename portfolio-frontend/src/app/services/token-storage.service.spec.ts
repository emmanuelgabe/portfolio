import { TestBed } from '@angular/core/testing';
import { TokenStorageService } from './token-storage.service';
import { LoggerService } from './logger.service';
import { AccessTokenResponse } from '../models/auth.model';

describe('TokenStorageService', () => {
  const SESSION_HINT_KEY = 'portfolio.sessionHint';

  const mockAccessTokenResponse: AccessTokenResponse = {
    accessToken: 'mock-access-token',
    tokenType: 'Bearer',
    expiresIn: 900000,
    username: 'admin',
    role: 'ROLE_ADMIN',
  };

  let service: TokenStorageService;

  beforeEach(() => {
    localStorage.removeItem(SESSION_HINT_KEY);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: LoggerService,
          useValue: jasmine.createSpyObj('LoggerService', ['info', 'warn', 'error', 'debug']),
        },
      ],
    });
    service = TestBed.inject(TokenStorageService);
  });

  afterEach(() => {
    localStorage.removeItem(SESSION_HINT_KEY);
  });

  // ========== Session Hint Tests ==========

  it('should_returnFalse_when_shouldAttemptSessionRestoreCalledWithoutSessionHint', () => {
    // Act
    const result = service.shouldAttemptSessionRestore();

    // Assert
    expect(result).toBeFalse();
  });

  it('should_returnTrue_when_shouldAttemptSessionRestoreCalledWithSessionHintAndNoToken', () => {
    // Arrange
    service.markSessionActive();

    // Act
    const result = service.shouldAttemptSessionRestore();

    // Assert
    expect(result).toBeTrue();
  });

  it('should_returnFalse_when_shouldAttemptSessionRestoreCalledWithTokenInMemory', () => {
    // Arrange
    service.markSessionActive();
    service.saveTokens(mockAccessTokenResponse);

    // Act
    const result = service.shouldAttemptSessionRestore();

    // Assert
    expect(result).toBeFalse();
  });

  it('should_returnFalse_when_shouldAttemptSessionRestoreCalledAfterClearSessionHint', () => {
    // Arrange
    service.markSessionActive();
    service.clearSessionHint();

    // Act
    const result = service.shouldAttemptSessionRestore();

    // Assert
    expect(result).toBeFalse();
  });

  it('should_storeNoTokenMaterial_when_markSessionActiveCalled', () => {
    // Arrange
    service.saveTokens(mockAccessTokenResponse);

    // Act
    service.markSessionActive();

    // Assert
    expect(localStorage.getItem(SESSION_HINT_KEY)).toBe('1');
    expect(JSON.stringify(localStorage)).not.toContain(mockAccessTokenResponse.accessToken);
  });
});
