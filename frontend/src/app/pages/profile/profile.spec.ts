import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { Profile } from './profile';
import { AuthService } from '../../services/auth.service';

const baseUrl = 'http://127.0.0.1:8000';
const exampleAttempt = {
  id: 42,
  mission: {
    id: 2,
    title: 'Планка з віршем',
    description: 'Прочитай вірш у планці',
    category: 'sport',
    difficulty: 'easy',
    xp: 30,
  },
  status: 'in_progress',
  started_at: '2026-12-06T09:00:00Z',
  completed_at: null,
  earned_xp: 0,
};
const baseStats = {
  total_xp: 530,
  level: 2,
  xp_in_level: 30,
  xp_to_next_level: 470,
  completed_missions: 11,
  active_missions: 1,
  streak_days: 3,
};

describe('Profile — FE-70', () => {
  let component: Profile;
  let fixture: ComponentFixture<Profile>;
  let http: HttpTestingController;
  let authService: AuthService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Profile],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    authService.startSession('test-token');
    fixture = TestBed.createComponent(Profile);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    authService.endSession();
  });

  function flushInitialLoad(
    attempts: unknown[] = [],
    stats: typeof baseStats = baseStats,
  ): void {
    const req = http.expectOne(`${baseUrl}/users/me`);
    expect(req.request.headers.get('Authorization')).toBe('Bearer test-token');
    req.flush({
      id: 1,
      email: 'user@example.com',
      display_name: 'Тестовий користувач',
      nickname: 'tester',
      avatar_id: 'cat',
      stats,
      recent_completed_missions: [],
    });
    const missions = http.expectOne(r =>
      r.url === `${baseUrl}/users/me/missions` && r.params.get('status') === 'in_progress',
    );
    missions.flush({ items: attempts });
    fixture.detectChanges();
  }

  it('renders the real profile, streak, level and current mission', () => {
    flushInitialLoad([exampleAttempt]);
    const html = (fixture.nativeElement as HTMLElement).textContent || '';
    expect(html).toContain('Тестовий користувач');
    expect(html).toContain('@tester');
    expect(html).toContain('Рівень 2');
    expect(html).toContain('30/500 XP');
    expect(html).toContain('530 XP');
    expect(html).toContain('До рівня 3 — 470 XP');
    const bar = (fixture.nativeElement as HTMLElement).querySelector('[role="progressbar"]');
    expect(bar?.getAttribute('aria-valuenow')).toBe('30');
    expect(bar?.getAttribute('aria-valuemax')).toBe('500');
    expect(html).toContain('Планка з віршем');
    expect(component.stats()[0].value).toBe(3);
  });

  it('RMG-88: has no add-friend action and explains the empty list', () => {
    flushInitialLoad([]);
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('.friend--add')).toBeNull();
    expect(page.textContent).not.toContain('Додати друга');
    expect(page.textContent).toContain('Друзі поки недоступні.');
  });

  it('FE-66: displays server streak and statistics only after loading', () => {
    const page = fixture.nativeElement as HTMLElement;
    expect(page.textContent).toContain('Завантажуємо статистику...');
    expect(page.querySelector('.stat--fire')).toBeNull();
    flushInitialLoad([]);
    const fire = page.querySelector<HTMLElement>('.stat--fire');
    expect(fire?.textContent).toContain('3');
    expect(fire?.textContent).toContain('Днів поспіль');
    expect(component.stats()[2].value).toBe(11);
  });

  it('FE-65: updates level bar correctly at the 500 XP threshold', () => {
    flushInitialLoad([exampleAttempt], {
      ...baseStats,
      total_xp: 970,
      level: 2,
      xp_in_level: 470,
      xp_to_next_level: 30,
    });
    component.completeMission(42);
    http.expectOne(`${baseUrl}/users/me/missions/42/complete`).flush({
      user_mission: { ...exampleAttempt, status: 'completed', earned_xp: 30 },
      stats: {
        ...baseStats,
        total_xp: 1000,
        level: 3,
        xp_in_level: 0,
        xp_to_next_level: 500,
        completed_missions: 12,
        active_missions: 0,
      },
    });
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.textContent).toContain('Рівень 3');
    expect(page.textContent).toContain('0/500 XP');
    expect(page.textContent).toContain('До рівня 4 — 500 XP');
    expect(page.textContent).toContain('1000 XP');
    expect(page.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('0');
    expect(component.progress()).toBe(0);
  });

  it('completes a saved attempt, not a catalog mission ID', () => {
    flushInitialLoad([exampleAttempt]);
    component.completeMission(42);
    const request = http.expectOne(`${baseUrl}/users/me/missions/42/complete`);
    expect(request.request.method).toBe('POST');
    request.flush({
      user_mission: { ...exampleAttempt, status: 'completed', earned_xp: 30 },
      stats: {
        ...baseStats,
        total_xp: 560,
        xp_in_level: 60,
        xp_to_next_level: 440,
        completed_missions: 12,
        active_missions: 0,
      },
    });
    expect(component.missions()).toEqual([]);
    expect(component.user().totalXp).toBe(560);
    expect(component.user().xp).toBe(60);
    expect(component.stats()[2].value).toBe(12);
    expect(component.recentCompleted()[0].id).toBe(42);
  });
});
