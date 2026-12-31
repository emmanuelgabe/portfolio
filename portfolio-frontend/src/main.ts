import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, withInMemoryScrolling, Router } from '@angular/router';
import { provideHttpClient, withInterceptors, withXhr } from '@angular/common/http';
import { provideAnimations } from '@angular/platform-browser/animations';
import { provideToastr } from 'ngx-toastr';
import {
  isDevMode,
  ErrorHandler,
  APP_INITIALIZER,
  provideZoneChangeDetection,
} from '@angular/core';
import { provideServiceWorker } from '@angular/service-worker';
import { provideTranslateService } from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import * as Sentry from '@sentry/angular';
import { Chart, registerables } from 'chart.js';

// Register Chart.js components
Chart.register(...registerables);
import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { jwtInterceptor } from './app/interceptors/jwt.interceptor';
import { retryInterceptor } from './app/interceptors/retry.interceptor';
import { loggingInterceptor } from './app/interceptors/logging.interceptor';
import { provideSessionRestore } from './app/services/auth.service';
import { environment } from './environments/environment';

// Initialize Sentry before bootstrapping
if (environment.sentry.enabled && environment.sentry.dsn) {
  Sentry.init({
    dsn: environment.sentry.dsn,
    environment: environment.production ? 'production' : 'development',
    release: environment.version,
    integrations: [Sentry.browserTracingIntegration()],
    tracesSampleRate: environment.sentry.tracesSampleRate,
    // The SDK collects these categories by default: keep personal data and payloads out of reports
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: { request: false, response: false },
      httpBodies: [],
      genAI: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
    },
  });
}

bootstrapApplication(AppComponent, {
  providers: [
    provideZoneChangeDetection(),
    provideAnimations(),
    provideToastr({
      timeOut: 3000,
      positionClass: 'toast-top-right',
      preventDuplicates: true,
      progressBar: true,
    }),
    provideHttpClient(
      withXhr(),
      withInterceptors([jwtInterceptor, retryInterceptor, loggingInterceptor])
    ),
    provideRouter(
      routes,
      withInMemoryScrolling({
        scrollPositionRestoration: 'top',
        anchorScrolling: 'enabled',
      })
    ),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
    provideTranslateService({
      defaultLanguage: 'fr',
    }),
    provideTranslateHttpLoader({
      prefix: './assets/i18n/',
      suffix: '.json',
    }),
    // Sentry error handler and tracing
    {
      provide: ErrorHandler,
      useValue: Sentry.createErrorHandler({
        showDialog: false,
      }),
    },
    {
      provide: Sentry.TraceService,
      deps: [Router],
    },
    {
      provide: APP_INITIALIZER,
      useFactory: () => () => {},
      deps: [Sentry.TraceService],
      multi: true,
    },
    provideSessionRestore(),
  ],
}).catch((err) => {
  console.error(err);
  if (environment.sentry.enabled) {
    Sentry.captureException(err);
  }
});
