import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { AuthService } from './auth.service';
import { QuestionnaireApiService } from './questionnaire-api.service';

describe('QuestionnaireApiService — RMG-82', () => {
  let http: HttpTestingController;
  let api: QuestionnaireApiService;
  let auth: AuthService;
  const url = 'http://127.0.0.1:8000/users/me/questionnaire';

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    auth = TestBed.inject(AuthService);
    auth.startSession('user-token');
    api = TestBed.inject(QuestionnaireApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    auth.endSession();
  });

  it('gets the questionnaire for the authenticated user', () => {
    let result: unknown;
    api.getQuestionnaire().subscribe(data => (result = data));
    const request = http.expectOne(url);
    expect(request.request.method).toBe('GET');
    expect(request.request.headers.get('Authorization')).toBe('Bearer user-token');
    const response = {
      answers: { categories: ['sport'], difficulty: 'easy' },
      updated_at: '2026-12-13T10:00:00Z',
    };
    request.flush(response);
    expect(result).toEqual(response);
  });

  it('sends the answers in PUT JSON, not as query parameters', () => {
    api.saveQuestionnaire({ categories: ['education', 'sport'], difficulty: 'medium' }).subscribe();
    const request = http.expectOne(url);
    expect(request.request.method).toBe('PUT');
    expect(request.request.headers.get('Authorization')).toBe('Bearer user-token');
    expect(request.request.body).toEqual({
      answers: { categories: ['education', 'sport'], difficulty: 'medium' },
    });
    request.flush({ answers: request.request.body.answers, updated_at: '2026-12-13T10:00:00Z' });
  });
});
