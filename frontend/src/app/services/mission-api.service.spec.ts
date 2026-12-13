import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from './auth.service';
import { MissionApiService } from './mission-api.service';

describe('MissionApiService', () => {
  let authService: AuthService;
  let httpTestingController: HttpTestingController;
  let missionApi: MissionApiService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    authService = TestBed.inject(AuthService);
    httpTestingController = TestBed.inject(HttpTestingController);
    missionApi = TestBed.inject(MissionApiService);
  });

  afterEach(() => {
    httpTestingController.verify();
    authService.endSession();
  });

  it('sends the stored session token when requesting a filtered mission', () => {
    authService.startSession('test-token');

    missionApi.getRandomMission({ category: 'sport', difficulty: 'easy' }).subscribe();

    const request = httpTestingController.expectOne(
      (req) => req.url === 'http://127.0.0.1:8000/missions/random',
    );
    expect(request.request.params.get('category')).toBe('sport');
    expect(request.request.params.get('difficulty')).toBe('easy');
    expect(request.request.headers.get('Authorization')).toBe('Bearer test-token');
    request.flush({
      id: 2,
      title: 'Планка з віршем',
      description: 'Виконай місію',
      category: 'sport',
      difficulty: 'easy',
      xp: 30,
    });
  });
  it('RMG-71: loads only completed attempts when the filter is applied', () => {
    authService.startSession('test-token');
    let result: unknown;
    missionApi.getMyMissions('completed').subscribe(data => (result = data));

    const request = httpTestingController.expectOne(req =>
      req.url === 'http://127.0.0.1:8000/users/me/missions',
    );
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('status')).toBe('completed');
    expect(request.request.headers.get('Authorization')).toBe('Bearer test-token');
    request.flush({ items: [] });
    expect(result).toEqual({ items: [] });
  });

  it('RMG-71: forwards completion errors instead of awarding XP locally', () => {
    authService.startSession('test-token');
    let responseStatus: number | null = null;
    let success = false;
    missionApi.completeMission(42).subscribe({
      next: () => (success = true),
      error: error => (responseStatus = error.status),
    });

    const request = httpTestingController.expectOne(
      'http://127.0.0.1:8000/users/me/missions/42/complete',
    );
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Authorization')).toBe('Bearer test-token');
    request.flush({ detail: 'Already completed' }, {
      status: 409,
      statusText: 'Conflict',
    });
    expect(success).toBe(false);
    expect(responseStatus).toBe(409);
  });

});
