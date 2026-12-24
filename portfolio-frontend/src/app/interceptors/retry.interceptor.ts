import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { retry, timer } from 'rxjs';
import { LoggerService } from '../services/logger.service';

const REFRESH_ENDPOINT = '/api/auth/refresh';

/**
 * HTTP Interceptor for retrying failed requests
 *
 * Automatically retries requests that fail due to connection issues (ECONNREFUSED)
 * which typically occur during application startup when backend is not yet ready.
 *
 * Configuration:
 * - Retries: 3 attempts
 * - Delay: 1 second between attempts
 * - Retries connection errors and 5xx responses, not 4xx responses
 * - Skips the token refresh endpoint: it has a low hourly quota per IP, and AuthService
 *   handles its retries
 */
export const retryInterceptor: HttpInterceptorFn = (req, next) => {
  const logger = inject(LoggerService);

  if (req.url.includes(REFRESH_ENDPOINT)) {
    return next(req);
  }

  return next(req).pipe(
    retry({
      count: 3,
      delay: (error: HttpErrorResponse, retryCount: number) => {
        // Only retry connection errors (ECONNREFUSED, network issues) and server errors
        if (error.status === 0 || error.status >= 500) {
          const delayMs = 1000; // 1 second delay

          logger.debug('[RETRY_INTERCEPTOR] Retrying request', {
            url: req.url,
            method: req.method,
            attempt: retryCount + 1,
            maxRetries: 3,
            delayMs: delayMs,
            errorStatus: error.status,
          });

          return timer(delayMs);
        }

        // Don't retry client errors (4xx)
        throw error;
      },
    })
  );
};
