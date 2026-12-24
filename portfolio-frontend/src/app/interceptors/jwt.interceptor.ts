import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, map, of, switchMap, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { LoggerService } from '../services/logger.service';
import { TokenStorageService } from '../services/token-storage.service';

/**
 * JWT HTTP Interceptor
 * Automatically attaches Authorization header with JWT token to outgoing requests
 * Handles 401 errors by attempting token refresh and retrying the request
 */
export const jwtInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const logger = inject(LoggerService);
  const tokenStorage = inject(TokenStorageService);

  const token = authService.getToken();
  const isAuthEndpoint = req.url.includes('/api/auth/');

  // Clone request and add Authorization header if token exists and not auth endpoint
  let authReq = req;
  if (token && !isAuthEndpoint) {
    authReq = req.clone({
      setHeaders: {
        Authorization: `Bearer ${token}`,
      },
    });

    logger.debug('[JWT_INTERCEPTOR] Added Authorization header', {
      method: req.method,
      url: req.url,
    });
  }

  /**
   * Refresh the token, then retry the request once. Errors of the retried request are
   * returned as they are: they say nothing about the session.
   */
  const refreshAndRetry = (originalError: HttpErrorResponse) => {
    let temporaryError: unknown;

    return authService.refreshToken().pipe(
      map(() => authService.getToken()),
      catchError((refreshError) => {
        // Only a 401 means that the session is over
        if (refreshError.status === 401) {
          logger.error('[JWT_INTERCEPTOR] Refresh token rejected, redirecting to login', {
            status: refreshError.status,
            message: refreshError.message,
          });
          authService.logout();
          return throwError(() => refreshError);
        }

        logger.warn('[JWT_INTERCEPTOR] Token refresh unavailable, keeping session', {
          status: refreshError.status,
          message: refreshError.message,
        });
        temporaryError = refreshError;
        return of(null);
      }),
      switchMap((newToken) => {
        if (newToken) {
          logger.info('[JWT_INTERCEPTOR] Token refreshed, retrying request', { url: req.url });
          return next(req.clone({ setHeaders: { Authorization: `Bearer ${newToken}` } }));
        }

        if (temporaryError === undefined) {
          logger.error('[JWT_INTERCEPTOR] No token after refresh');
          return throwError(() => originalError);
        }

        // The backend rejects an expired token even on public endpoints: retry without it
        // so that public pages keep working until a refresh succeeds
        if (token) {
          return next(req).pipe(catchError(() => throwError(() => temporaryError)));
        }
        return throwError(() => temporaryError);
      })
    );
  };

  return next(authReq).pipe(
    catchError((error: HttpErrorResponse) => {
      // Logged out while the request was in flight: a refresh would re-create the session
      if (token && authService.getToken() === null) {
        return throwError(() => error);
      }

      // Handle 401 Unauthorized errors
      if (error.status === 401 && !isAuthEndpoint) {
        logger.warn('[JWT_INTERCEPTOR] 401 Unauthorized, attempting token refresh', {
          url: req.url,
        });
        return refreshAndRetry(error);
      }

      // Handle 403 Forbidden errors - might be expired token
      if (error.status === 403 && !isAuthEndpoint) {
        logger.warn('[JWT_INTERCEPTOR] 403 Forbidden - checking if token is expired', {
          url: req.url,
        });

        // Check if token is expired (backend might return 403 instead of 401)
        if (tokenStorage.isTokenExpired(0)) {
          logger.info('[JWT_INTERCEPTOR] Token is expired, attempting refresh despite 403');
          return refreshAndRetry(error);
        }

        logger.warn('[JWT_INTERCEPTOR] 403 Forbidden - genuine permission issue', {
          url: req.url,
        });
      }

      return throwError(() => error);
    })
  );
};
