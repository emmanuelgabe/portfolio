import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient, withInterceptors, withXhr } from '@angular/common/http';
import { Router } from '@angular/router';
import { AuthService, provideSessionRestore } from './auth.service';
import { LoggerService } from './logger.service';
import { jwtInterceptor } from '../interceptors/jwt.interceptor';
import { AccessTokenResponse } from '../models/auth.model';
import { environment } from '../../environments/environment';

/**
 * Wires the real AuthService, TokenStorageService and jwtInterceptor together, as in main.ts.
 * Regression coverage for NG0200: the restore used to run from the AuthService constructor,
 * and the refresh request re-entered AuthService through jwtInterceptor.
 */
describe('Session restore at startup', () => {
  const SESSION_HINT_KEY = 'portfolio.sessionHint';
  const refreshUrl = `${environment.apiUrl}/api/auth/refresh`;

  const mockAccessTokenResponse: AccessTokenResponse = {
    accessToken: 'mock-access-token',
    tokenType: 'Bearer',
    expiresIn: 150000,
    username: 'admin',
    role: 'ROLE_ADMIN',
  };

  let loggerSpy: jasmine.SpyObj<LoggerService>;

  function configure(withSessionRestore = true): void {
    loggerSpy = jasmine.createSpyObj('LoggerService', ['info', 'warn', 'error', 'debug']);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr(), withInterceptors([jwtInterceptor])),
        provideHttpClientTesting(),
        withSessionRestore ? provideSessionRestore() : [],
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate'], { url: '/' }) },
        { provide: LoggerService, useValue: loggerSpy },
      ],
    });
  }

  afterEach(() => {
    localStorage.removeItem(SESSION_HINT_KEY);
  });

  // ========== Startup Tests ==========

  it('should_restoreSession_when_appStartsWithSessionHint', () => {
    // Arrange
    localStorage.setItem(SESSION_HINT_KEY, '1');
    configure();

    // Act
    const authService = TestBed.inject(AuthService);
    const httpMock = TestBed.inject(HttpTestingController);
    httpMock.expectOne(refreshUrl).flush(mockAccessTokenResponse);

    // Assert
    expect(authService.isAuthenticated()).toBeTrue();
    expect(authService.isAdmin()).toBeTrue();
    expect(loggerSpy.error).not.toHaveBeenCalled();
    httpMock.verify();
  });

  it('should_blockBootstrapUntilRestored_when_appStartsWithSessionHint', async () => {
    // Arrange
    localStorage.setItem(SESSION_HINT_KEY, '1');
    configure();

    // Act
    const initStatus = TestBed.inject(ApplicationInitStatus);
    const doneBeforeResponse = initStatus.done;
    TestBed.inject(HttpTestingController).expectOne(refreshUrl).flush(mockAccessTokenResponse);
    await initStatus.donePromise;

    // Assert - guards run after bootstrap, so they must see the restored session
    expect(doneBeforeResponse).toBeFalse();
    expect(TestBed.inject(AuthService).isAuthenticated()).toBeTrue();
  });

  it('should_notSendRefreshRequest_when_serviceCreatedWithoutInitializer', () => {
    // Arrange
    localStorage.setItem(SESSION_HINT_KEY, '1');
    configure(false);

    // Act
    TestBed.inject(AuthService);

    // Assert - the constructor must stay free of HTTP calls
    TestBed.inject(HttpTestingController).expectNone(refreshUrl);
    expect(loggerSpy.error).not.toHaveBeenCalled();
  });

  it('should_notSendRefreshRequest_when_appStartsWithoutSessionHint', () => {
    // Arrange
    configure();

    // Act
    const authService = TestBed.inject(AuthService);
    const httpMock = TestBed.inject(HttpTestingController);

    // Assert
    httpMock.expectNone(refreshUrl);
    expect(authService.isAuthenticated()).toBeFalse();
    httpMock.verify();
  });

  it('should_removeSessionHint_when_refreshTokenRejectedAtStartup', () => {
    // Arrange
    localStorage.setItem(SESSION_HINT_KEY, '1');
    configure();

    // Act
    const authService = TestBed.inject(AuthService);
    TestBed.inject(HttpTestingController)
      .expectOne(refreshUrl)
      .flush({ message: 'Invalid refresh token' }, { status: 401, statusText: 'Unauthorized' });

    // Assert
    expect(authService.isAuthenticated()).toBeFalse();
    expect(localStorage.getItem(SESSION_HINT_KEY)).toBeNull();
  });
});
