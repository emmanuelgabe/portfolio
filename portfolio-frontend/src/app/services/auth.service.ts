import { EnvironmentProviders, Injectable, inject, provideAppInitializer } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import {
  BehaviorSubject,
  defer,
  Observable,
  throwError,
  timer,
  Subscription,
  Subject,
  of,
} from 'rxjs';
import {
  tap,
  catchError,
  switchMap,
  retry,
  timeout,
  finalize,
  map,
  takeUntil,
  throwIfEmpty,
} from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { LoggerService } from './logger.service';
import { TokenStorageService } from './token-storage.service';
import { LoginRequest, AccessTokenResponse, User } from '../models/auth.model';

/**
 * Authentication service with JWT token management.
 *
 * Security architecture:
 * - Access token: stored in memory only (TokenStorageService)
 * - Refresh token: stored in HttpOnly cookie (managed by backend)
 *
 * This hybrid approach protects against XSS attacks while maintaining
 * a seamless user experience with automatic session restoration.
 */
@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly logger = inject(LoggerService);
  private readonly tokenStorage = inject(TokenStorageService);

  private readonly apiUrl = `${environment.apiUrl}/api/auth`;
  private readonly REFRESH_BUFFER_SECONDS = 60;
  private readonly REFRESH_TIMEOUT_MS = 10000;
  private readonly REFRESH_RETRY_COUNT = 2;
  private readonly REFRESH_RETRY_DELAY_MS = 5000;

  private currentUserSubject = new BehaviorSubject<User | null>(null);
  public currentUser$ = this.currentUserSubject.asObservable();

  private refreshTimerSubscription?: Subscription;
  private isRefreshing = false;
  private refreshSubject = new Subject<AccessTokenResponse>();
  private readonly loggedOut$ = new Subject<void>();

  /**
   * Restore the session via the HttpOnly refresh token cookie.
   * Called once by an app initializer, before the initial navigation, so that guards
   * see the restored session. Must not run from the constructor: the refresh request
   * goes through jwtInterceptor, which injects this service (NG0200 circular DI).
   * Never errors, so a failed restore cannot abort application bootstrap.
   *
   * @returns Observable that completes once the restore attempt is finished
   */
  restoreSession(): Observable<void> {
    if (!this.tokenStorage.shouldAttemptSessionRestore()) {
      this.logger.debug('[AUTH_INIT] No session to restore');
      return of(undefined);
    }

    this.logger.info('[AUTH_INIT] Attempting session restore via refresh token');

    return this.refreshToken().pipe(
      tap(() => this.logger.info('[AUTH_INIT] Session restored via refresh token')),
      map(() => undefined),
      catchError((error) => {
        this.logger.warn('[AUTH_INIT] Session restore failed', { status: error.status });
        return of(undefined);
      })
    );
  }

  /**
   * Authenticate user with username and password.
   * Access token is returned in response body and stored in memory.
   * Refresh token is set as HttpOnly cookie by the backend.
   *
   * @param credentials Login credentials
   * @returns Observable of AccessTokenResponse
   */
  login(credentials: LoginRequest): Observable<AccessTokenResponse> {
    this.logger.info('[AUTH_LOGIN] Login attempt', { username: credentials.username });

    return this.http
      .post<AccessTokenResponse>(`${this.apiUrl}/login`, credentials, {
        withCredentials: true, // Required for cookies
      })
      .pipe(
        tap((response) => {
          this.handleAuthenticationSuccess(response);
          this.logger.info('[AUTH_LOGIN] Login successful', { username: credentials.username });
        }),
        catchError((error) => {
          this.logger.error('[AUTH_LOGIN] Login failed', {
            username: credentials.username,
            status: error.status,
            message: error.message,
          });
          return throwError(() => error);
        })
      );
  }

  /**
   * Logout current user.
   * Clears local state immediately and cancels any refresh in progress, whose late response
   * would otherwise re-create the session. The backend then revokes the refresh token and
   * clears the HttpOnly cookie.
   */
  logout(): void {
    this.logger.info('[AUTH_LOGOUT] Logout initiated');
    this.tokenStorage.clearSessionHint();
    this.clearAuthenticationState();
    this.loggedOut$.next();

    this.http
      .post(
        `${this.apiUrl}/logout`,
        {},
        {
          withCredentials: true, // Required to send/clear cookies
        }
      )
      .pipe(
        catchError((error) => {
          this.logger.warn('[AUTH_LOGOUT] Logout endpoint error (local state already cleared)', {
            status: error.status,
          });
          return of(null);
        })
      )
      .subscribe({
        complete: () => this.logger.info('[AUTH_LOGOUT] Logout completed'),
      });
  }

  /**
   * Refresh access token using refresh token from HttpOnly cookie.
   * Uses synchronous flag to prevent race conditions from concurrent calls.
   *
   * @returns Observable of new AccessTokenResponse
   */
  refreshToken(): Observable<AccessTokenResponse> {
    if (this.isRefreshing) {
      this.logger.debug('[AUTH_REFRESH] Refresh already in progress, waiting for completion');
      return this.refreshSubject.asObservable();
    }

    this.isRefreshing = true;
    let settled = false;
    this.logger.debug('[AUTH_REFRESH] Refreshing access token');

    return this.http
      .post<AccessTokenResponse>(
        `${this.apiUrl}/refresh`,
        {},
        {
          withCredentials: true, // Required to send refresh token cookie
        }
      )
      .pipe(
        timeout(this.REFRESH_TIMEOUT_MS),
        takeUntil(this.loggedOut$),
        throwIfEmpty(() => new Error('Token refresh cancelled by logout')),
        tap((response) => {
          settled = true;
          this.tokenStorage.saveTokens(response);
          this.tokenStorage.markSessionActive();
          const user = this.tokenStorage.getCurrentUser();
          this.currentUserSubject.next(user);

          this.scheduleTokenRefresh();
          this.logger.info('[AUTH_REFRESH] Token refresh successful');

          this.refreshSubject.next(response);
          this.refreshSubject.complete();

          this.refreshSubject = new Subject<AccessTokenResponse>();
          this.isRefreshing = false;
        }),
        catchError((error) => {
          settled = true;
          this.logger.error('[AUTH_REFRESH] Token refresh failed', {
            status: error.status,
            message: error.message,
          });

          this.refreshSubject.error(error);
          this.refreshSubject = new Subject<AccessTokenResponse>();
          this.isRefreshing = false;

          // Only a 401 means the refresh token is invalid. Network errors, timeouts, 5xx and
          // 429 (rate limit) are temporary: keep the session so that a later refresh restores it
          if (error.status === 401) {
            this.tokenStorage.clearSessionHint();

            // No user during the initial silent restore: nothing to clear, no redirect
            if (this.currentUserSubject.value !== null) {
              this.clearAuthenticationState();
            }
          }
          return throwError(() => error);
        }),
        finalize(() => {
          // Unsubscribed before completion (e.g. scheduled refresh cancelled):
          // release waiting callers so later refreshes are not blocked.
          // Checks this request only: isRefreshing may already belong to a newer one
          if (!settled) {
            this.refreshSubject.error(new Error('Token refresh cancelled'));
            this.refreshSubject = new Subject<AccessTokenResponse>();
            this.isRefreshing = false;
          }
        })
      );
  }

  /**
   * Check if user is currently authenticated.
   * @returns True if valid token exists in memory
   */
  isAuthenticated(): boolean {
    return this.tokenStorage.hasValidToken();
  }

  /**
   * Get current access token from memory.
   * @returns Access token or null
   */
  getToken(): string | null {
    return this.tokenStorage.getAccessToken();
  }

  /**
   * Get current user.
   * @returns Current user or null
   */
  getCurrentUser(): User | null {
    return this.currentUserSubject.value;
  }

  /**
   * Check if current user has admin role.
   * @returns True if user is admin
   */
  isAdmin(): boolean {
    return this.getCurrentUser()?.isAdmin ?? false;
  }

  /**
   * Handle successful authentication.
   * Saves tokens in memory, updates user state, and schedules refresh.
   */
  private handleAuthenticationSuccess(response: AccessTokenResponse): void {
    this.tokenStorage.saveTokens(response);
    this.tokenStorage.markSessionActive();
    const user = this.tokenStorage.getCurrentUser();
    this.currentUserSubject.next(user);
    this.scheduleTokenRefresh();
  }

  /**
   * Clear authentication state and navigate to login.
   */
  private clearAuthenticationState(): void {
    this.cancelTokenRefresh();
    this.tokenStorage.clear();
    this.currentUserSubject.next(null);

    // Don't redirect to login if in demo mode
    const currentUrl = this.router.url;
    if (!currentUrl.startsWith('/admindemo')) {
      void this.router.navigate(['/login']);
    }
  }

  /**
   * Schedule automatic token refresh before expiration.
   * Applies 60-second buffer and minimum 2-minute threshold.
   */
  private scheduleTokenRefresh(): void {
    this.cancelTokenRefresh();

    const timeUntilExpiration = this.tokenStorage.getTimeUntilExpiration();
    const refreshTime = timeUntilExpiration - this.REFRESH_BUFFER_SECONDS * 1000;
    const MIN_REFRESH_TIME = 120000;

    if (refreshTime < MIN_REFRESH_TIME) {
      this.logger.warn('[AUTH_SCHEDULE] Token expires too soon, not scheduling automatic refresh', {
        timeUntilExpirationMs: timeUntilExpiration,
        timeUntilExpirationMin: Math.round(timeUntilExpiration / 60000),
        refreshTimeMs: refreshTime,
        minRequiredMs: MIN_REFRESH_TIME,
      });
      return;
    }

    this.logger.info('[AUTH_SCHEDULE] Scheduling token refresh', {
      refreshInMs: refreshTime,
      refreshInMinutes: Math.round(refreshTime / 60000),
    });

    this.refreshTimerSubscription = timer(refreshTime)
      .pipe(
        switchMap(() => {
          this.logger.info('[AUTH_SCHEDULE] Executing scheduled token refresh');
          return this.refreshWithRetry();
        })
      )
      .subscribe({
        error: (error) => {
          this.logger.error('[AUTH_SCHEDULE] Scheduled refresh failed', {
            error: error.message,
          });
        },
      });
  }

  /**
   * Refresh the token, retrying temporary failures within the expiration buffer.
   * A 401 is final, and retrying a 429 would only use up more of the refresh quota.
   */
  private refreshWithRetry(): Observable<AccessTokenResponse> {
    return defer(() => this.refreshToken()).pipe(
      retry({
        count: this.REFRESH_RETRY_COUNT,
        delay: (error, retryCount) => {
          if (error.status === 401 || error.status === 429) {
            return throwError(() => error);
          }
          this.logger.warn('[AUTH_SCHEDULE] Scheduled refresh failed, retrying', {
            attempt: retryCount,
            status: error.status,
          });
          return timer(this.REFRESH_RETRY_DELAY_MS);
        },
      })
    );
  }

  /**
   * Cancel scheduled token refresh.
   */
  private cancelTokenRefresh(): void {
    if (this.refreshTimerSubscription) {
      this.refreshTimerSubscription.unsubscribe();
      this.refreshTimerSubscription = undefined;
      this.logger.debug('[AUTH_SCHEDULE] Token refresh cancelled');
    }
  }
}

/**
 * Restore the admin session before the initial navigation so that route guards see it.
 *
 * @returns Environment providers registering the session restore app initializer
 */
export function provideSessionRestore(): EnvironmentProviders {
  return provideAppInitializer(() => inject(AuthService).restoreSession());
}
