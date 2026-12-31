import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { retryInterceptor } from './retry.interceptor';
import { LoggerService } from '../services/logger.service';

describe('retryInterceptor', () => {
  let httpClient: HttpClient;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr(), withInterceptors([retryInterceptor])),
        provideHttpClientTesting(),
        { provide: LoggerService, useValue: jasmine.createSpyObj('LoggerService', ['debug']) },
      ],
    });
    httpClient = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  // ========== Retry Tests ==========

  it('should_retryRequest_when_requestFailsWith503', fakeAsync(() => {
    // Arrange
    let result: unknown;
    httpClient.get('/api/projects').subscribe((response) => (result = response));

    // Act
    httpMock
      .expectOne('/api/projects')
      .flush({ message: 'Error' }, { status: 503, statusText: 'Service Unavailable' });
    tick(1000);
    httpMock.expectOne('/api/projects').flush([]);

    // Assert
    expect(result).toEqual([]);
  }));

  it('should_notRetryRequest_when_tokenRefreshFailsWith503', fakeAsync(() => {
    // Arrange
    let failure: { status: number } | undefined;
    httpClient.post('/api/auth/refresh', {}).subscribe({ error: (error) => (failure = error) });

    // Act
    httpMock
      .expectOne('/api/auth/refresh')
      .flush({ message: 'Error' }, { status: 503, statusText: 'Service Unavailable' });
    tick(5000);

    // Assert
    httpMock.expectNone('/api/auth/refresh');
    expect(failure?.status).toBe(503);
  }));
});
