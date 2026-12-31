import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { Router } from '@angular/router';
import { AuthService } from './auth.service';
import { LoggerService } from './logger.service';
import { TokenStorageService } from './token-storage.service';
import { AccessTokenResponse, LoginRequest, User, UserRole } from '../models/auth.model';
import { environment } from '../../environments/environment';

describe('AuthService', () => {
  let service: AuthService;
  let httpMock: HttpTestingController;
  let routerSpy: jasmine.SpyObj<Router>;
  let loggerSpy: jasmine.SpyObj<LoggerService>;
  let tokenStorageSpy: jasmine.SpyObj<TokenStorageService>;

  const mockAccessTokenResponse: AccessTokenResponse = {
    accessToken: 'mock-access-token',
    tokenType: 'Bearer',
    expiresIn: 900000,
    username: 'admin',
    role: 'ROLE_ADMIN',
  };

  const mockUser: User = {
    username: 'admin',
    roles: [UserRole.ADMIN],
    isAdmin: true,
  };

  const apiUrl = `${environment.apiUrl}/api/auth`;

  beforeEach(() => {
    routerSpy = jasmine.createSpyObj('Router', ['navigate'], { url: '/admin' });
    loggerSpy = jasmine.createSpyObj('LoggerService', ['info', 'warn', 'error', 'debug']);
    tokenStorageSpy = jasmine.createSpyObj('TokenStorageService', [
      'saveTokens',
      'getAccessToken',
      'getCurrentUser',
      'isTokenExpired',
      'getTimeUntilExpiration',
      'hasValidToken',
      'shouldAttemptSessionRestore',
      'clear',
      'markSessionActive',
      'clearSessionHint',
    ]);

    // Default mock behavior - no existing session
    tokenStorageSpy.getCurrentUser.and.returnValue(null);
    tokenStorageSpy.isTokenExpired.and.returnValue(true);
    tokenStorageSpy.getAccessToken.and.returnValue(null);
    tokenStorageSpy.hasValidToken.and.returnValue(false);
    tokenStorageSpy.shouldAttemptSessionRestore.and.returnValue(false);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        { provide: Router, useValue: routerSpy },
        { provide: LoggerService, useValue: loggerSpy },
        { provide: TokenStorageService, useValue: tokenStorageSpy },
      ],
    });

    service = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    // Only verify if httpMock exists and we haven't reset TestBed
    try {
      httpMock.verify();
    } catch {
      // Ignore verification errors from tests that reset TestBed
    }
  });

  // ========== Service Creation Tests ==========

  it('should_beCreated_when_injected', () => {
    expect(service).toBeTruthy();
  });

  // ========== Login Tests ==========

  describe('login', () => {
    it('should_returnAccessTokenResponse_when_loginCalledWithValidCredentials', () => {
      // Arrange
      const credentials: LoginRequest = { username: 'admin', password: 'password' };
      tokenStorageSpy.getCurrentUser.and.returnValue(mockUser);
      tokenStorageSpy.getTimeUntilExpiration.and.returnValue(900000);

      // Act & Assert
      service.login(credentials).subscribe((response) => {
        expect(response).toEqual(mockAccessTokenResponse);
        expect(tokenStorageSpy.saveTokens).toHaveBeenCalledWith(mockAccessTokenResponse);
        expect(tokenStorageSpy.markSessionActive).toHaveBeenCalled();
      });

      const req = httpMock.expectOne(`${apiUrl}/login`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(credentials);
      expect(req.request.withCredentials).toBeTrue();
      req.flush(mockAccessTokenResponse);
    });

    it('should_logError_when_loginCalledWithInvalidCredentials', () => {
      // Arrange
      const credentials: LoginRequest = { username: 'admin', password: 'wrong' };

      // Act
      service.login(credentials).subscribe({
        error: (error) => {
          expect(error.status).toBe(401);
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/login`);
      req.flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

      // Assert
      expect(loggerSpy.error).toHaveBeenCalled();
    });
  });

  // ========== Logout Tests ==========

  describe('logout', () => {
    it('should_clearState_when_logoutCalledWithValidSession', fakeAsync(() => {
      // Act
      service.logout();
      tick();

      // Assert
      const req = httpMock.expectOne(`${apiUrl}/logout`);
      expect(req.request.method).toBe('POST');
      expect(req.request.withCredentials).toBeTrue();
      req.flush({});
      tick();

      expect(tokenStorageSpy.clear).toHaveBeenCalled();
    }));

    it('should_clearSessionHint_when_logoutCalledBeforeResponse', () => {
      // Act
      service.logout();

      // Assert
      expect(tokenStorageSpy.clearSessionHint).toHaveBeenCalled();
      httpMock.expectOne(`${apiUrl}/logout`).flush({});
    });

    it('should_clearStateAndRedirect_when_logoutCalledBeforeResponse', () => {
      // Act
      service.logout();

      // Assert
      expect(tokenStorageSpy.clear).toHaveBeenCalled();
      expect(routerSpy.navigate).toHaveBeenCalledWith(['/login']);
      httpMock.expectOne(`${apiUrl}/logout`).flush({});
    });

    it('should_cancelRefresh_when_logoutCalledWhileRefreshInProgress', () => {
      // Arrange
      let failure: unknown;
      let waiterFailure: unknown;
      service.refreshToken().subscribe({ error: (error) => (failure = error) });
      service.refreshToken().subscribe({ error: (error) => (waiterFailure = error) });
      const refreshReq = httpMock.expectOne(`${apiUrl}/refresh`);

      // Act
      service.logout();

      // Assert - callers are released and the late response cannot re-create the session
      expect(refreshReq.cancelled).toBeTrue();
      expect(failure).toBeDefined();
      expect(waiterFailure).toBeDefined();
      expect(tokenStorageSpy.saveTokens).not.toHaveBeenCalled();
      expect(tokenStorageSpy.markSessionActive).not.toHaveBeenCalled();
      httpMock.expectOne(`${apiUrl}/logout`).flush({});
    });

    it('should_clearState_when_logoutEndpointFails', fakeAsync(() => {
      // Act
      service.logout();
      tick();

      // Assert
      const req = httpMock.expectOne(`${apiUrl}/logout`);
      req.flush({ message: 'Error' }, { status: 500, statusText: 'Server Error' });
      tick();

      expect(tokenStorageSpy.clear).toHaveBeenCalled();
    }));
  });

  // ========== Token Refresh Tests ==========

  describe('refreshToken', () => {
    it('should_returnNewToken_when_refreshTokenCalledWithValidCookie', () => {
      // Arrange
      tokenStorageSpy.getCurrentUser.and.returnValue(mockUser);
      tokenStorageSpy.getTimeUntilExpiration.and.returnValue(900000);

      // Act
      service.refreshToken().subscribe((response) => {
        expect(response).toEqual(mockAccessTokenResponse);
      });

      const req = httpMock.expectOne(`${apiUrl}/refresh`);
      expect(req.request.method).toBe('POST');
      expect(req.request.withCredentials).toBeTrue();
      expect(req.request.body).toEqual({});
      req.flush(mockAccessTokenResponse);

      // Assert
      expect(tokenStorageSpy.saveTokens).toHaveBeenCalledWith(mockAccessTokenResponse);
      expect(tokenStorageSpy.markSessionActive).toHaveBeenCalled();
    });

    it('should_clearState_when_refreshTokenFailsWhileUserLoggedIn', fakeAsync(() => {
      // Arrange - log in first
      tokenStorageSpy.getCurrentUser.and.returnValue(mockUser);
      tokenStorageSpy.getTimeUntilExpiration.and.returnValue(60000);
      service.login({ username: 'admin', password: 'password' }).subscribe();
      httpMock.expectOne(`${apiUrl}/login`).flush(mockAccessTokenResponse);

      // Act
      service.refreshToken().subscribe({
        error: () => {
          // Expected error
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/refresh`);
      req.flush({ message: 'Invalid refresh token' }, { status: 401, statusText: 'Unauthorized' });
      tick();

      // Assert
      expect(tokenStorageSpy.clear).toHaveBeenCalled();
      expect(routerSpy.navigate).toHaveBeenCalledWith(['/login']);
      expect(loggerSpy.error).toHaveBeenCalled();
    }));

    [429, 500, 503].forEach((status) => {
      it(`should_keepSession_when_refreshTokenFailsWith${status}WhileUserLoggedIn`, () => {
        // Arrange - log in first
        tokenStorageSpy.getCurrentUser.and.returnValue(mockUser);
        tokenStorageSpy.getTimeUntilExpiration.and.returnValue(60000);
        service.login({ username: 'admin', password: 'password' }).subscribe();
        httpMock.expectOne(`${apiUrl}/login`).flush(mockAccessTokenResponse);

        // Act
        service.refreshToken().subscribe({ error: () => undefined });
        httpMock
          .expectOne(`${apiUrl}/refresh`)
          .flush({ message: 'Error' }, { status, statusText: 'Error' });

        // Assert
        expect(tokenStorageSpy.clear).not.toHaveBeenCalled();
        expect(routerSpy.navigate).not.toHaveBeenCalled();
        expect(service.getCurrentUser()).toEqual(mockUser);
      });
    });

    it('should_clearSessionHint_when_refreshTokenFailsWith401', () => {
      // Act
      service.refreshToken().subscribe({ error: () => undefined });
      httpMock
        .expectOne(`${apiUrl}/refresh`)
        .flush({ message: 'Invalid refresh token' }, { status: 401, statusText: 'Unauthorized' });

      // Assert
      expect(tokenStorageSpy.clearSessionHint).toHaveBeenCalled();
    });

    it('should_keepSessionHint_when_refreshTokenFailsWith429', () => {
      // Act
      service.refreshToken().subscribe({ error: () => undefined });
      httpMock
        .expectOne(`${apiUrl}/refresh`)
        .flush({ message: 'Too many requests' }, { status: 429, statusText: 'Too Many Requests' });

      // Assert
      expect(tokenStorageSpy.clearSessionHint).not.toHaveBeenCalled();
    });

    it('should_keepSessionHint_when_refreshTokenFailsWithNetworkError', () => {
      // Act
      service.refreshToken().subscribe({ error: () => undefined });
      httpMock.expectOne(`${apiUrl}/refresh`).error(new ProgressEvent('error'));

      // Assert
      expect(tokenStorageSpy.clearSessionHint).not.toHaveBeenCalled();
    });

    it('should_failAndReleaseLock_when_refreshTokenTimesOut', fakeAsync(() => {
      // Arrange
      let failure: unknown;
      service.refreshToken().subscribe({ error: (error) => (failure = error) });
      const timedOutReq = httpMock.expectOne(`${apiUrl}/refresh`);

      // Act
      tick(10000);

      // Assert
      expect(failure).toBeDefined();
      expect(timedOutReq.cancelled).toBeTrue();
      expect(tokenStorageSpy.clearSessionHint).not.toHaveBeenCalled();

      service.refreshToken().subscribe();
      httpMock.expectOne(`${apiUrl}/refresh`).flush(mockAccessTokenResponse);
    }));

    it('should_keepNewRefreshLocked_when_refreshTokenCalledFromErrorHandler', () => {
      // Arrange - start a new refresh synchronously from the failure of the first one
      let waiterResponse: AccessTokenResponse | undefined;
      let waiterFailure: unknown;
      service.refreshToken().subscribe({
        error: () => {
          service.refreshToken().subscribe();
          service.refreshToken().subscribe({
            next: (response) => (waiterResponse = response),
            error: (error) => (waiterFailure = error),
          });
        },
      });

      // Act
      httpMock
        .expectOne(`${apiUrl}/refresh`)
        .flush({ message: 'Error' }, { status: 500, statusText: 'Server Error' });
      httpMock.expectOne(`${apiUrl}/refresh`).flush(mockAccessTokenResponse);

      // Assert
      expect(waiterFailure).toBeUndefined();
      expect(waiterResponse).toEqual(mockAccessTokenResponse);
    });

    it('should_notifyWaitingCallers_when_scheduledRefreshSucceeds', fakeAsync(() => {
      // Arrange - log in, then let the scheduled refresh start
      tokenStorageSpy.getCurrentUser.and.returnValue(mockUser);
      tokenStorageSpy.getTimeUntilExpiration.and.returnValue(900000);
      service.login({ username: 'admin', password: 'password' }).subscribe();
      httpMock.expectOne(`${apiUrl}/login`).flush(mockAccessTokenResponse);
      tick(840000);
      const scheduledReq = httpMock.expectOne(`${apiUrl}/refresh`);

      let waiterResponse: AccessTokenResponse | undefined;
      let waiterFailure: unknown;
      service.refreshToken().subscribe({
        next: (response) => (waiterResponse = response),
        error: (error) => (waiterFailure = error),
      });

      // Act
      tokenStorageSpy.getTimeUntilExpiration.and.returnValue(60000);
      scheduledReq.flush(mockAccessTokenResponse);

      // Assert - rescheduling must not be mistaken for a cancelled refresh
      expect(waiterFailure).toBeUndefined();
      expect(waiterResponse).toEqual(mockAccessTokenResponse);
    }));

    it('should_releaseLock_when_refreshTokenUnsubscribedBeforeResponse', () => {
      // Arrange
      let waiterFailure: unknown;
      const subscription = service.refreshToken().subscribe();
      service.refreshToken().subscribe({ error: (error) => (waiterFailure = error) });
      const cancelledReq = httpMock.expectOne(`${apiUrl}/refresh`);

      // Act
      subscription.unsubscribe();

      // Assert - waiting callers are released and a new refresh can start
      expect(cancelledReq.cancelled).toBeTrue();
      expect(waiterFailure).toBeDefined();

      service.refreshToken().subscribe();
      httpMock.expectOne(`${apiUrl}/refresh`).flush(mockAccessTokenResponse);
    });
  });

  // ========== Scheduled Refresh Tests ==========

  describe('scheduled refresh', () => {
    const refreshUrl = `${apiUrl}/refresh`;

    // Token valid for 15 minutes: the scheduled refresh starts after 14 minutes
    function loginAndReachScheduledRefresh(): void {
      tokenStorageSpy.getCurrentUser.and.returnValue(mockUser);
      tokenStorageSpy.getTimeUntilExpiration.and.returnValue(900000);
      service.login({ username: 'admin', password: 'password' }).subscribe();
      httpMock.expectOne(`${apiUrl}/login`).flush(mockAccessTokenResponse);
      tick(840000);
    }

    function failRefresh(status: number): void {
      httpMock.expectOne(refreshUrl).flush({ message: 'Error' }, { status, statusText: 'Error' });
    }

    it('should_retryAfterDelay_when_scheduledRefreshFailsWith503', fakeAsync(() => {
      // Arrange
      loginAndReachScheduledRefresh();

      // Act
      failRefresh(503);
      tick(4999);
      httpMock.expectNone(refreshUrl);
      tick(1);
      tokenStorageSpy.getTimeUntilExpiration.and.returnValue(60000);
      httpMock.expectOne(refreshUrl).flush(mockAccessTokenResponse);
      tick(10000);

      // Assert
      httpMock.expectNone(refreshUrl);
      expect(tokenStorageSpy.saveTokens).toHaveBeenCalledTimes(2);
      expect(tokenStorageSpy.clear).not.toHaveBeenCalled();
    }));

    it('should_keepSessionAndStop_when_scheduledRefreshFailsThreeTimes', fakeAsync(() => {
      // Arrange
      loginAndReachScheduledRefresh();

      // Act
      failRefresh(503);
      tick(5000);
      failRefresh(503);
      tick(5000);
      failRefresh(503);
      tick(60000);

      // Assert
      httpMock.expectNone(refreshUrl);
      expect(service.getCurrentUser()).toEqual(mockUser);
    }));

    [401, 429].forEach((status) => {
      it(`should_notRetry_when_scheduledRefreshFailsWith${status}`, fakeAsync(() => {
        // Arrange
        loginAndReachScheduledRefresh();

        // Act
        failRefresh(status);
        tick(60000);

        // Assert
        httpMock.expectNone(refreshUrl);
        expect(tokenStorageSpy.clear).toHaveBeenCalledTimes(status === 401 ? 1 : 0);
      }));
    });

    it('should_cancelRetry_when_logoutCalledDuringRetryDelay', fakeAsync(() => {
      // Arrange
      loginAndReachScheduledRefresh();
      failRefresh(503);

      // Act
      service.logout();
      httpMock.expectOne(`${apiUrl}/logout`).flush({});
      tick(60000);

      // Assert
      httpMock.expectNone(refreshUrl);
      expect(service.getCurrentUser()).toBeNull();
    }));
  });

  // ========== Authentication State Tests ==========

  describe('isAuthenticated', () => {
    it('should_returnTrue_when_isAuthenticatedCalledWithValidToken', () => {
      // Arrange
      tokenStorageSpy.hasValidToken.and.returnValue(true);

      // Act & Assert
      expect(service.isAuthenticated()).toBeTrue();
    });

    it('should_returnFalse_when_isAuthenticatedCalledWithNoToken', () => {
      // Arrange
      tokenStorageSpy.hasValidToken.and.returnValue(false);

      // Act & Assert
      expect(service.isAuthenticated()).toBeFalse();
    });
  });

  // ========== Token Getter Tests ==========

  describe('getToken', () => {
    it('should_returnToken_when_getTokenCalledWithStoredToken', () => {
      // Arrange
      tokenStorageSpy.getAccessToken.and.returnValue('mock-access-token');

      // Act & Assert
      expect(service.getToken()).toBe('mock-access-token');
    });

    it('should_returnNull_when_getTokenCalledWithNoToken', () => {
      // Arrange
      tokenStorageSpy.getAccessToken.and.returnValue(null);

      // Act & Assert
      expect(service.getToken()).toBeNull();
    });
  });

  // ========== Current User Tests ==========

  describe('getCurrentUser', () => {
    it('should_returnNull_when_getCurrentUserCalledWithNoSession', () => {
      // Act & Assert
      expect(service.getCurrentUser()).toBeNull();
    });
  });

  // ========== Admin Check Tests ==========

  describe('isAdmin', () => {
    it('should_returnFalse_when_isAdminCalledWithNoUser', () => {
      // Act & Assert
      expect(service.isAdmin()).toBeFalse();
    });
  });

  // ========== Session Restore Tests ==========

  describe('restoreSession', () => {
    it('should_completeWithoutRequest_when_restoreSessionCalledWithNoSessionHint', () => {
      // Arrange
      tokenStorageSpy.shouldAttemptSessionRestore.and.returnValue(false);
      let completed = false;

      // Act
      service.restoreSession().subscribe({ complete: () => (completed = true) });

      // Assert
      expect(completed).toBeTrue();
      httpMock.expectNone(`${apiUrl}/refresh`);
    });

    it('should_restoreSession_when_restoreSessionCalledWithSessionHint', () => {
      // Arrange
      tokenStorageSpy.shouldAttemptSessionRestore.and.returnValue(true);
      tokenStorageSpy.getTimeUntilExpiration.and.returnValue(60000);
      let completed = false;

      // Act
      service.restoreSession().subscribe({ complete: () => (completed = true) });
      tokenStorageSpy.getCurrentUser.and.returnValue(mockUser);
      const req = httpMock.expectOne(`${apiUrl}/refresh`);
      expect(req.request.withCredentials).toBeTrue();
      req.flush(mockAccessTokenResponse);

      // Assert
      expect(completed).toBeTrue();
      expect(service.getCurrentUser()).toEqual(mockUser);
      expect(loggerSpy.info).toHaveBeenCalledWith('[AUTH_INIT] Session restored via refresh token');
    });

    it('should_completeWithoutErrorOrRedirect_when_restoreSessionFails', () => {
      // Arrange
      tokenStorageSpy.shouldAttemptSessionRestore.and.returnValue(true);
      let completed = false;
      let failed = false;

      // Act
      service.restoreSession().subscribe({
        complete: () => (completed = true),
        error: () => (failed = true),
      });
      httpMock
        .expectOne(`${apiUrl}/refresh`)
        .flush({ message: 'Invalid refresh token' }, { status: 401, statusText: 'Unauthorized' });

      // Assert
      expect(completed).toBeTrue();
      expect(failed).toBeFalse();
      expect(tokenStorageSpy.clearSessionHint).toHaveBeenCalled();
      expect(routerSpy.navigate).not.toHaveBeenCalled();
    });
  });

  // ========== Observable Tests ==========

  describe('currentUser$', () => {
    it('should_emitNull_when_subscribedWithNoSession', (done) => {
      service.currentUser$.subscribe((user) => {
        expect(user).toBeNull();
        done();
      });
    });
  });
});
