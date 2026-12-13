import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';

import { Home } from './home';
import { AuthService } from '../../services/auth.service';
import type { UserMissionAttempt, UserProfile } from '../../services/mission-api.service';

const baseUrl = 'http://127.0.0.1:8000';
const exampleMission = {
  id: 2,
  title: 'Планка з віршем',
  description: 'Прочитай вірш у планці',
  category: 'sport' as const,
  difficulty: 'easy' as const,
  xp: 30,
};
const exampleAttempt: UserMissionAttempt = {
  id: 17,
  mission: exampleMission,
  status: 'in_progress',
  started_at: '2026-12-06T09:00:00Z',
  completed_at: null,
  earned_xp: 0,
};
const profile: UserProfile = {
  id: 1,
  email: 'test@example.com',
  display_name: null,
  nickname: null,
  avatar_id: null,
  stats: {
    total_xp: 80,
    level: 1,
    xp_in_level: 80,
    xp_to_next_level: 420,
    completed_missions: 2,
    active_missions: 1,
    streak_days: 2,
  },
  recent_completed_missions: [],
};

describe('Home — FE-68', () => {
  let fixture: ComponentFixture<Home>;
  let component: Home;
  let authService: AuthService;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    authService = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
    authService.startSession('test-token');
    fixture = TestBed.createComponent(Home);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    authService.endSession();
  });

  function flushInitialLoad(attempts: UserMissionAttempt[] = []): void {
    const missionReq = http.expectOne(req =>
      req.url === `${baseUrl}/users/me/missions` && req.params.get('status') === 'in_progress',
    );
    expect(missionReq.request.headers.get('Authorization')).toBe('Bearer test-token');
    missionReq.flush({ items: attempts });
    http.expectOne(`${baseUrl}/users/me`).flush(profile);
    fixture.detectChanges();
  }

  it('restores active missions and XP after entering the page', () => {
    flushInitialLoad([exampleAttempt]);
    expect(component.xp()).toBe(80);
    expect(component.streak()).toBe(2);
    expect(component.myMissions()[0].id).toBe(17);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Прочитай вірш у планці');
  });

  it('starts the selected catalog mission and saves the attempt', () => {
    flushInitialLoad([]);
    component.openGenerate();
    component.category.set('sport');
    component.generate();
    http.expectOne(req => req.url === `${baseUrl}/missions/random`).flush(exampleMission);

    component.acceptGenerated();
    const startReq = http.expectOne(`${baseUrl}/users/me/missions`);
    expect(startReq.request.method).toBe('POST');
    expect(startReq.request.body).toEqual({ mission_id: 2 });
    startReq.flush(exampleAttempt, { status: 201, statusText: 'Created' });
    expect(component.myMissions()[0].id).toBe(17);
    expect(component.view()).toBe('home');
  });

  it('completes the saved attempt and updates XP from the server', () => {
    flushInitialLoad([exampleAttempt]);
    component.completeMission(17);
    const completeReq = http.expectOne(`${baseUrl}/users/me/missions/17/complete`);
    expect(completeReq.request.method).toBe('POST');
    completeReq.flush({
      user_mission: { ...exampleAttempt, status: 'completed', earned_xp: 30 },
      stats: { ...profile.stats, total_xp: 110, completed_missions: 3, active_missions: 0 },
    });
    expect(component.myMissions()).toEqual([]);
    expect(component.xp()).toBe(110);
    expect(component.completed()).toBe(3);
  });

  it('logs out using the existing AuthService', () => {
    flushInitialLoad([]);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component.logout();
    const request = http.expectOne(`${baseUrl}/auth/logout`);
    expect(request.request.headers.get('Authorization')).toBe('Bearer test-token');
    request.flush(null);
    expect(authService.isAuthenticated()).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });
});
