import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { jwtInterceptor } from './jwt.interceptor';
import { AuthService } from '../services/auth.service';
import { LoggerService } from '../services/logger.service';
import { TokenStorageService } from '../services/token-storage.service';
import { AccessTokenResponse } from '../models/auth.model';
import { of, throwError } from 'rxjs';

describe('jwtInterceptor', () => {
  let httpClient: HttpClient;
  let httpMock: HttpTestingController;
  let authServiceSpy: jasmine.SpyObj<AuthService>;
  let loggerSpy: jasmine.SpyObj<LoggerService>;
  let tokenStorageSpy: jasmine.SpyObj<TokenStorageService>;

  const mockAccessTokenResponse: AccessTokenResponse = {
    accessToken: 'new-access-token',
    tokenType: 'Bearer',
    expiresIn: 900000,
    username: 'admin',
    role: 'ROLE_ADMIN',
  };

  beforeEach(() => {
    authServiceSpy = jasmine.createSpyObj('AuthService', ['getToken', 'refreshToken', 'logout']);
    loggerSpy = jasmine.createSpyObj('LoggerService', ['debug', 'info', 'warn', 'error']);
    tokenStorageSpy = jasmine.createSpyObj('TokenStorageService', ['isTokenExpired']);

    // Default mock behavior
    authServiceSpy.getToken.and.returnValue(null);
    tokenStorageSpy.isTokenExpired.and.returnValue(false);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr(), withInterceptors([jwtInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: authServiceSpy },
        { provide: LoggerService, useValue: loggerSpy },
        { provide: TokenStorageService, useValue: tokenStorageSpy },
      ],
    });

    httpClient = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  // ========== Authorization Header Tests ==========

  describe('Authorization header', () => {
    it('should_addAuthHeader_when_requestMadeWithValidToken', () => {
      // Arrange
      authServiceSpy.getToken.and.returnValue('mock-access-token');

      // Act
      httpClient.get('/api/projects').subscribe();

      // Assert
      const req = httpMock.expectOne('/api/projects');
      expect(req.request.headers.has('Authorization')).toBeTrue();
      expect(req.request.headers.get('Authorization')).toBe('Bearer mock-access-token');
      req.flush([]);
    });

    it('should_notAddAuthHeader_when_requestMadeWithNoToken', () => {
      // Arrange
      authServiceSpy.getToken.and.returnValue(null);

      // Act
      httpClient.get('/api/projects').subscribe();

      // Assert
      const req = httpMock.expectOne('/api/projects');
      expect(req.request.headers.has('Authorization')).toBeFalse();
      req.flush([]);
    });

    it('should_notAddAuthHeader_when_requestMadeToAuthEndpoint', () => {
      // Arrange
      authServiceSpy.getToken.and.returnValue('mock-access-token');

      // Act
      httpClient.post('/api/auth/login', {}).subscribe();

      // Assert
      const req = httpMock.expectOne('/api/auth/login');
      expect(req.request.headers.has('Authorization')).toBeFalse();
      req.flush({});
    });

    it('should_notAddAuthHeader_when_requestMadeToRefreshEndpoint', () => {
      // Arrange
      authServiceSpy.getToken.and.returnValue('mock-access-token');

      // Act
      httpClient.post('/api/auth/refresh', {}).subscribe();

      // Assert
      const req = httpMock.expectOne('/api/auth/refresh');
      expect(req.request.headers.has('Authorization')).toBeFalse();
      req.flush({});
    });
  });

  // ========== 401 Error Handling Tests ==========

  describe('401 error handling', () => {
    it('should_refreshToken_when_requestFailsWith401', () => {
      // Arrange
      authServiceSpy.getToken.and.returnValues('old-token', 'old-token', 'new-token');
      authServiceSpy.refreshToken.and.returnValue(of(mockAccessTokenResponse));

      // Act
      httpClient.get('/api/admin/projects').subscribe();

      // First request fails with 401
      const req = httpMock.expectOne('/api/admin/projects');
      req.flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

      // After refresh, retry request
      const retryReq = httpMock.expectOne('/api/admin/projects');
      expect(retryReq.request.headers.get('Authorization')).toBe('Bearer new-token');
      retryReq.flush([]);

      // Assert
      expect(authServiceSpy.refreshToken).toHaveBeenCalled();
    });

    it('should_logout_when_refreshTokenFailsAfter401', () => {
      // Arrange
      authServiceSpy.getToken.and.returnValue('expired-token');
      authServiceSpy.refreshToken.and.returnValue(
        throwError(() => ({ status: 401, message: 'Invalid refresh token' }))
      );

      // Act
      httpClient.get('/api/admin/projects').subscribe({
        error: () => {
          // Expected error
        },
      });

      const req = httpMock.expectOne('/api/admin/projects');
      req.flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

      // Assert
      expect(authServiceSpy.logout).toHaveBeenCalled();
    });

    it('should_loadPublicDataWithoutToken_when_refreshTokenFailsWith429', () => {
      // Arrange
      let result: unknown;
      authServiceSpy.getToken.and.returnValue('expired-token');
      authServiceSpy.refreshToken.and.returnValue(throwError(() => ({ status: 429 })));

      // Act
      httpClient.get('/api/projects').subscribe((response) => (result = response));
      httpMock
        .expectOne('/api/projects')
        .flush({ message: 'Expired' }, { status: 401, statusText: 'Unauthorized' });
      const publicReq = httpMock.expectOne('/api/projects');
      publicReq.flush([]);

      // Assert
      expect(publicReq.request.headers.has('Authorization')).toBeFalse();
      expect(result).toEqual([]);
      expect(authServiceSpy.logout).not.toHaveBeenCalled();
    });

    it('should_returnRefreshErrorWithoutLogout_when_refreshTokenFailsWith503OnAdminRequest', () => {
      // Arrange
      let failure: { status: number } | undefined;
      authServiceSpy.getToken.and.returnValue('expired-token');
      authServiceSpy.refreshToken.and.returnValue(throwError(() => ({ status: 503 })));

      // Act
      httpClient.get('/api/admin/projects').subscribe({ error: (error) => (failure = error) });
      httpMock
        .expectOne('/api/admin/projects')
        .flush({ message: 'Expired' }, { status: 401, statusText: 'Unauthorized' });
      httpMock
        .expectOne('/api/admin/projects')
        .flush({ message: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });

      // Assert
      expect(failure?.status).toBe(503);
      expect(authServiceSpy.logout).not.toHaveBeenCalled();
    });

    it('should_returnErrorWithoutLogout_when_retriedRequestFailsAfterRefresh', () => {
      // Arrange
      let failure: { status: number } | undefined;
      authServiceSpy.getToken.and.returnValue('mock-token');
      authServiceSpy.refreshToken.and.returnValue(of(mockAccessTokenResponse));

      // Act
      httpClient.get('/api/admin/projects/9').subscribe({ error: (error) => (failure = error) });
      httpMock
        .expectOne('/api/admin/projects/9')
        .flush({ message: 'Expired' }, { status: 401, statusText: 'Unauthorized' });
      httpMock
        .expectOne('/api/admin/projects/9')
        .flush({ message: 'Not found' }, { status: 404, statusText: 'Not Found' });

      // Assert
      expect(failure?.status).toBe(404);
      expect(authServiceSpy.logout).not.toHaveBeenCalled();
    });

    it('should_notRefreshToken_when_requestFailsWith401AfterLogout', () => {
      // Arrange
      let failure: { status: number } | undefined;
      authServiceSpy.getToken.and.returnValues('old-token', null);

      // Act
      httpClient.get('/api/admin/projects').subscribe({ error: (error) => (failure = error) });
      httpMock
        .expectOne('/api/admin/projects')
        .flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

      // Assert
      expect(failure?.status).toBe(401);
      expect(authServiceSpy.refreshToken).not.toHaveBeenCalled();
    });

    it('should_notRefreshToken_when_authEndpointFailsWith401', () => {
      // Arrange
      authServiceSpy.getToken.and.returnValue('mock-token');

      // Act
      httpClient.post('/api/auth/login', {}).subscribe({
        error: () => {
          // Expected error
        },
      });

      const req = httpMock.expectOne('/api/auth/login');
      req.flush({ message: 'Bad credentials' }, { status: 401, statusText: 'Unauthorized' });

      // Assert
      expect(authServiceSpy.refreshToken).not.toHaveBeenCalled();
    });
  });

  // ========== 403 Error Handling Tests ==========

  describe('403 error handling', () => {
    it('should_refreshToken_when_requestFailsWith403AndTokenExpired', () => {
      // Arrange
      authServiceSpy.getToken.and.returnValues('expired-token', 'expired-token', 'new-token');
      tokenStorageSpy.isTokenExpired.and.returnValue(true);
      authServiceSpy.refreshToken.and.returnValue(of(mockAccessTokenResponse));

      // Act
      httpClient.get('/api/admin/projects').subscribe();

      // First request fails with 403
      const req = httpMock.expectOne('/api/admin/projects');
      req.flush({ message: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });

      // After refresh, retry request
      const retryReq = httpMock.expectOne('/api/admin/projects');
      expect(retryReq.request.headers.get('Authorization')).toBe('Bearer new-token');
      retryReq.flush([]);

      // Assert
      expect(authServiceSpy.refreshToken).toHaveBeenCalled();
    });

    it('should_notReplayRequestOrLogout_when_anonymousRequestFailsWith403AndRefreshFailsWith429', () => {
      // Arrange
      let failure: { status: number } | undefined;
      tokenStorageSpy.isTokenExpired.and.returnValue(true);
      authServiceSpy.refreshToken.and.returnValue(throwError(() => ({ status: 429 })));

      // Act
      httpClient.get('/api/admin/projects').subscribe({ error: (error) => (failure = error) });
      httpMock
        .expectOne('/api/admin/projects')
        .flush({ message: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });

      // Assert - afterEach verifies that no second request was sent
      expect(failure?.status).toBe(429);
      expect(authServiceSpy.logout).not.toHaveBeenCalled();
    });

    it('should_notRefreshToken_when_requestFailsWith403AndTokenValid', () => {
      // Arrange
      authServiceSpy.getToken.and.returnValue('valid-token');
      tokenStorageSpy.isTokenExpired.and.returnValue(false);

      // Act
      httpClient.get('/api/admin/restricted').subscribe({
        error: () => {
          // Expected error - genuine permission issue
        },
      });

      const req = httpMock.expectOne('/api/admin/restricted');
      req.flush({ message: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });

      // Assert
      expect(authServiceSpy.refreshToken).not.toHaveBeenCalled();
    });

    it('should_notRefreshToken_when_authEndpointFailsWith403', () => {
      // Arrange
      authServiceSpy.getToken.and.returnValue('mock-token');
      tokenStorageSpy.isTokenExpired.and.returnValue(true);

      // Act
      httpClient.post('/api/auth/logout', {}).subscribe({
        error: () => {
          // Expected error
        },
      });

      const req = httpMock.expectOne('/api/auth/logout');
      req.flush({ message: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });

      // Assert
      expect(authServiceSpy.refreshToken).not.toHaveBeenCalled();
    });
  });

  // ========== Other Error Handling Tests ==========

  describe('other errors', () => {
    it('should_notRefreshToken_when_requestFailsWith404', () => {
      // Arrange
      authServiceSpy.getToken.and.returnValue('valid-token');

      // Act
      httpClient.get('/api/projects/999').subscribe({
        error: (error) => {
          expect(error.status).toBe(404);
        },
      });

      const req = httpMock.expectOne('/api/projects/999');
      req.flush({ message: 'Not found' }, { status: 404, statusText: 'Not Found' });

      // Assert
      expect(authServiceSpy.refreshToken).not.toHaveBeenCalled();
    });

    it('should_notRefreshToken_when_requestFailsWith500', () => {
      // Arrange
      authServiceSpy.getToken.and.returnValue('valid-token');

      // Act
      httpClient.get('/api/projects').subscribe({
        error: (error) => {
          expect(error.status).toBe(500);
        },
      });

      const req = httpMock.expectOne('/api/projects');
      req.flush({ message: 'Server error' }, { status: 500, statusText: 'Internal Server Error' });

      // Assert
      expect(authServiceSpy.refreshToken).not.toHaveBeenCalled();
    });
  });

  // ========== Logging Tests ==========

  describe('logging', () => {
    it('should_logDebug_when_authHeaderAdded', () => {
      // Arrange
      authServiceSpy.getToken.and.returnValue('mock-token');

      // Act
      httpClient.get('/api/projects').subscribe();

      const req = httpMock.expectOne('/api/projects');
      req.flush([]);

      // Assert
      expect(loggerSpy.debug).toHaveBeenCalledWith(
        '[JWT_INTERCEPTOR] Added Authorization header',
        jasmine.objectContaining({
          method: 'GET',
          url: '/api/projects',
        })
      );
    });

    it('should_logWarning_when_401ErrorReceived', () => {
      // Arrange
      authServiceSpy.getToken.and.returnValues('old-token', 'old-token', 'new-token');
      authServiceSpy.refreshToken.and.returnValue(of(mockAccessTokenResponse));

      // Act
      httpClient.get('/api/admin/projects').subscribe();

      const req = httpMock.expectOne('/api/admin/projects');
      req.flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

      const retryReq = httpMock.expectOne('/api/admin/projects');
      retryReq.flush([]);

      // Assert
      expect(loggerSpy.warn).toHaveBeenCalledWith(
        '[JWT_INTERCEPTOR] 401 Unauthorized, attempting token refresh',
        jasmine.objectContaining({
          url: '/api/admin/projects',
        })
      );
    });
  });
});
