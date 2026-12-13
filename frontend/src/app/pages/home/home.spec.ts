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

  function flushInitialLoad(
    attempts: UserMissionAttempt[] = [],
    profileData: UserProfile = profile,
  ): void {
    const missionReq = http.expectOne(req =>
      req.url === `${baseUrl}/users/me/missions` && req.params.get('status') === 'in_progress',
    );
    expect(missionReq.request.headers.get('Authorization')).toBe('Bearer test-token');
    missionReq.flush({ items: attempts });
    http.expectOne(`${baseUrl}/users/me`).flush(profileData);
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

  it('RMG-82: requests a personalized mission with the current Bearer token', () => {
    flushInitialLoad([]);
    component.openPersonalized();
    const request = http.expectOne(`${baseUrl}/missions/personalized`);
    expect(request.request.method).toBe('GET');
    expect(request.request.headers.get('Authorization')).toBe('Bearer test-token');
    request.flush(exampleMission);
    fixture.detectChanges();

    expect(component.view()).toBe('personalized');
    expect(component.generated()).toEqual(exampleMission);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Прийняти виклик');

    component.acceptGenerated();
    const startRequest = http.expectOne(`${baseUrl}/users/me/missions`);
    expect(startRequest.request.body).toEqual({ mission_id: exampleMission.id });
    startRequest.flush(exampleAttempt, { status: 201, statusText: 'Created' });
    expect(component.myMissions()[0].id).toBe(17);
  });

  it('RMG-82: shows a link to questionnaire when no personalized mission is available', () => {
    flushInitialLoad([]);
    component.openPersonalized();
    http.expectOne(`${baseUrl}/missions/personalized`).flush({ detail: 'No matching missions' }, {
      status: 404,
      statusText: 'Not Found',
    });
    fixture.detectChanges();
    expect(component.generated()).toBeNull();
    expect(component.requestError()).toContain('Анкета не заповнена');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Налаштувати інтереси');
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

  it('FE-65/66: displays backend level, progress bar, total XP and streak', () => {
    const profileData: UserProfile = {
      ...profile,
      stats: {
        ...profile.stats,
        total_xp: 525,
        level: 2,
        xp_in_level: 25,
        xp_to_next_level: 475,
        streak_days: 4,
      },
    };
    flushInitialLoad([], profileData);
    const page = fixture.nativeElement as HTMLElement;
    expect(page.textContent).toContain('Рівень 2');
    expect(page.textContent).toContain('25/500 XP');
    expect(page.textContent).toContain('До рівня 3 залишилося 475 XP');
    expect(component.xp()).toBe(525);
    expect(component.streak()).toBe(4);
    const bar = page.querySelector<HTMLElement>('[role="progressbar"]');
    expect(bar?.getAttribute('aria-valuenow')).toBe('25');
    expect(bar?.getAttribute('aria-valuemax')).toBe('500');
    expect(bar?.querySelector<HTMLElement>('.level-progress__fill')?.style.width).toBe('5%');
  });

  it('FE-65/66: refreshes progress and daily streak after completing a mission', () => {
    flushInitialLoad([exampleAttempt], {
      ...profile,
      stats: {
        ...profile.stats,
        total_xp: 470,
        level: 1,
        xp_in_level: 470,
        xp_to_next_level: 30,
      },
    });
    component.completeMission(17);
    http.expectOne(`${baseUrl}/users/me/missions/17/complete`).flush({
      user_mission: { ...exampleAttempt, status: 'completed', earned_xp: 30 },
      stats: {
        ...profile.stats,
        total_xp: 500,
        level: 2,
        xp_in_level: 0,
        xp_to_next_level: 500,
        completed_missions: 3,
        active_missions: 0,
        streak_days: 3,
      },
    });
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent || '';
    expect(text).toContain('Рівень 2');
    expect(text).toContain('0/500 XP');
    expect(component.xp()).toBe(500);
    expect(component.streak()).toBe(3);
    expect(component.completed()).toBe(3);
    expect(component.levelProgressPercent()).toBe(0);
  });

  it('FE-66: does not show a misleading zero streak while loading or on API error', () => {
    const page = fixture.nativeElement as HTMLElement;
    expect(page.textContent).toContain('Завантажуємо XP, рівень і стрік...');
    http.expectOne(req => req.url === `${baseUrl}/users/me/missions`).flush({ items: [] });
    http.expectOne(`${baseUrl}/users/me`).flush({}, { status: 500, statusText: 'Server error' });
    fixture.detectChanges();
    expect(page.textContent).toContain('Не вдалося отримати статистику з сервера.');
    expect(page.querySelector('[role="progressbar"]')).toBeNull();
  });

  it('RMG-71: does not start another mission when one is already in progress', () => {
    flushInitialLoad([exampleAttempt]);
    component.openGenerate();
    component.category.set('education');
    component.generate();
    http.expectOne(req => req.url === `${baseUrl}/missions/random`).flush({
      ...exampleMission,
      id: 7,
      category: 'education',
    });

    component.acceptGenerated();
    http.expectNone(req => req.method === 'POST' && req.url === `${baseUrl}/users/me/missions`);
    expect(component.myMissions()).toEqual([exampleAttempt]);
    expect(component.requestError()).toContain('вже є активна місія');
  });

  it('RMG-71: guards against a double click on Start before the server responds', () => {
    flushInitialLoad([]);
    component.openGenerate();
    component.category.set('sport');
    component.generate();
    http.expectOne(req => req.url === `${baseUrl}/missions/random`).flush(exampleMission);

    component.acceptGenerated();
    component.acceptGenerated();
    const requests = http.match(req =>
      req.method === 'POST' && req.url === `${baseUrl}/users/me/missions`,
    );
    expect(requests.length).toBe(1);
    expect(requests[0].request.body).toEqual({ mission_id: 2 });
    requests[0].flush(exampleAttempt, { status: 201, statusText: 'Created' });
    expect(component.myMissions()[0].id).toBe(17);
  });

  it('RMG-71: recovers the active mission when the server rejects a duplicate start', () => {
    flushInitialLoad([]);
    component.openGenerate();
    component.category.set('sport');
    component.generate();
    http.expectOne(req => req.url === `${baseUrl}/missions/random`).flush(exampleMission);

    component.acceptGenerated();
    http.expectOne(`${baseUrl}/users/me/missions`).flush(
      { detail: 'Already has active mission' },
      { status: 409, statusText: 'Conflict' },
    );

    http.expectOne(req =>
      req.url === `${baseUrl}/users/me/missions` && req.params.get('status') === 'in_progress',
    ).flush({ items: [exampleAttempt] });
    http.expectOne(`${baseUrl}/users/me`).flush(profile);
    expect(component.myMissions()[0].id).toBe(17);
    expect(component.missionActionLoading()).toBe(false);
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

  it('shows recent completed missions from the existing profile response', () => {
    const completedAttempt: UserMissionAttempt = {
      ...exampleAttempt,
      status: 'completed',
      completed_at: '2026-12-06T09:15:00Z',
      earned_xp: 30,
    };
    flushInitialLoad([], {
      ...profile,
      recent_completed_missions: [completedAttempt],
    });

    const page = fixture.nativeElement as HTMLElement;
    expect(page.textContent).toContain('Останні перемоги');
    expect(page.querySelectorAll('.recent__item')).toHaveLength(1);
    expect(page.querySelector('.recent__item')?.textContent).toContain('Планка з віршем');
    expect(page.querySelector('.recent__item')?.textContent).toContain('+30 XP');
    http.expectNone(`${baseUrl}/users/me`); // Already included in initial load.
  });

  it('adds a newly completed mission to the visible history without another API call', () => {
    flushInitialLoad([exampleAttempt]);
    component.completeMission(17);
    http.expectOne(`${baseUrl}/users/me/missions/17/complete`).flush({
      user_mission: { ...exampleAttempt, status: 'completed', earned_xp: 30 },
      stats: { ...profile.stats, total_xp: 110, completed_missions: 3, active_missions: 0 },
    });
    fixture.detectChanges();

    expect(component.recentCompleted()).toHaveLength(1);
    expect((fixture.nativeElement as HTMLElement).querySelector('.recent__item')?.textContent)
      .toContain('Планка з віршем');
    http.expectNone(`${baseUrl}/users/me`);
  });

  it('offers a working generate button when the active mission list is empty', () => {
    flushInitialLoad([]);
    const page = fixture.nativeElement as HTMLElement;
    const button = page.querySelector<HTMLButtonElement>('.empty-missions button');
    expect(button).not.toBeNull();
    button?.click();
    expect(component.view()).toBe('generate');
  });

});
