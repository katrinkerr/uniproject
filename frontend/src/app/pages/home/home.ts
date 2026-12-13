import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import { forkJoin } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { AppSidebar } from '../../shared/app-sidebar/app-sidebar';
import {
  Mission,
  MissionApiService,
  MissionCategory,
  MissionDifficulty,
  ProgressStats,
  UserMissionAttempt,
} from '../../services/mission-api.service';

type View = 'home' | 'random' | 'generate' | 'personalized';
interface Category { id: MissionCategory; label: string; icon: string; }

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [AppSidebar],
  templateUrl: './home.html',
  styleUrl: './home.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home implements OnInit {
  private readonly missionApi = inject(MissionApiService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  // ---- стан сторінки: головна / рандом / генерація ----
  readonly view = signal<View>('home');

  readonly categories: Category[] = [
    { id: 'sport', label: 'Спорт', icon: '🚴' },
    { id: 'creativity', label: 'Творчість', icon: '🎨' },
    { id: 'education', label: 'Навчання', icon: '📖' },
    { id: 'household', label: 'Дім', icon: '🏠' },
    { id: 'mental_health', label: 'Ментальне здоров’я', icon: '💜' },
    { id: 'good_deeds', label: 'Добрі справи', icon: '💬' },
  ];

  readonly difficulties: { id: MissionDifficulty; label: string }[] = [
    { id: 'easy', label: 'Легка' },
    { id: 'medium', label: 'Середня' },
    { id: 'hard', label: 'Складна' },
  ];

  // ---- статистика лише з GET /users/me ----
  readonly progressStats = signal<ProgressStats | null>(null);
  readonly streak = computed(() => this.progressStats()?.streak_days ?? 0);
  readonly xp = computed(() => this.progressStats()?.total_xp ?? 0);
  readonly completed = computed(() => this.progressStats()?.completed_missions ?? 0);
  readonly levelProgressPercent = computed(() => {
    const stats = this.progressStats();
    if (!stats) return 0;
    const xpPerLevel = stats.xp_in_level + stats.xp_to_next_level;
    return xpPerLevel > 0
      ? Math.min(100, Math.max(0, (stats.xp_in_level / xpPerLevel) * 100))
      : 0;
  });

  // ---- рандом ----
  readonly randomOptions = signal<Mission[]>([]);
  readonly selectedRandomId = signal<number | null>(null);

  // ---- генерація ----
  readonly difficulty = signal<MissionDifficulty>('easy');
  readonly category = signal<MissionCategory | null>(null);
  readonly generated = signal<Mission | null>(null);
  readonly loading = signal(false);
  readonly requestError = signal('');
  readonly logoutError = signal('');
  readonly loggingOut = signal(false);

  // ---- мої місії / друзі ----
  readonly myMissions = signal<UserMissionAttempt[]>([]);
  readonly recentCompleted = signal<UserMissionAttempt[]>([]);
  readonly missionLoading = signal(true);
  readonly missionActionLoading = signal(false);
  readonly missionError = signal('');

  readonly friends = [
    { name: 'Qwerty123', status: 'Грає зараз', online: true },
    { name: 'Nazar99', status: 'Саморозвивається.', online: false },
    { name: 'Серйозний', status: '', online: false },
  ];

  readonly canGenerate = computed(() => this.category() !== null);

  categoryOf(id: string): Category {
    return this.categories.find(c => c.id === id) ?? this.categories[0];
  }

  difficultyLabel(d: MissionDifficulty): string {
    return this.difficulties.find(x => x.id === d)!.label;
  }

  ngOnInit(): void {
    this.loadSavedMissions();
  }

  private loadSavedMissions(): void {
    this.missionLoading.set(true);
    this.missionError.set('');
    this.progressStats.set(null);
    this.recentCompleted.set([]);
    forkJoin({
      missions: this.missionApi.getMyMissions('in_progress'),
      profile: this.missionApi.getMyProfile(),
    }).subscribe({
      next: ({ missions, profile }) => {
        this.myMissions.set(missions.items);
        this.recentCompleted.set(profile.recent_completed_missions.slice(0, 5));
        this.applyStats(profile.stats);
        this.missionLoading.set(false);
      },
      error: () => {
        this.missionLoading.set(false);
        this.missionError.set('Не вдалося завантажити твої місії та прогрес.');
      },
    });
  }

  private applyStats(stats: ProgressStats): void {
    this.progressStats.set(stats);
  }

  // ---- навігація між станами ----
  openRandom(): void {
    this.selectedRandomId.set(null);
    this.view.set('random');
    this.loading.set(true);
    this.requestError.set('');
    forkJoin([
      this.missionApi.getRandomMission(),
      this.missionApi.getRandomMission(),
      this.missionApi.getRandomMission(),
    ]).subscribe({
      next: (missions) => {
        this.randomOptions.set(missions);
        this.loading.set(false);
      },
      error: (error: unknown) => this.handleMissionError(error),
    });
  }

  openGenerate(): void {
    this.generated.set(null);
    this.view.set('generate');
  }

  back(): void {
    this.view.set('home');
  }

  openQuestionnaire(): void {
    void this.router.navigate(['/questionnaire']);
  }

  openProfile(): void {
    void this.router.navigate(['/profile']);
  }

  openPersonalized(): void {
    this.view.set('personalized');
    this.generated.set(null);
    this.loading.set(true);
    this.requestError.set('');
    this.missionApi.getPersonalizedMission().subscribe({
      next: mission => {
        this.generated.set(mission);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        if (error instanceof HttpErrorResponse && error.status === 404) {
          this.loading.set(false);
          this.requestError.set(
            'Анкета не заповнена або немає місій за твоїми інтересами. Зміни налаштування.',
          );
        } else {
          this.handleMissionError(error);
        }
      },
    });
  }

  openSettings(): void {
    void this.router.navigate(['/settings']);
  }

  logout(): void {
    this.loggingOut.set(true);
    this.logoutError.set('');
    this.authService.logout().subscribe({
      next: () => this.finishLogout(),
      error: (error: unknown) => {
        this.loggingOut.set(false);
        if (error instanceof HttpErrorResponse && error.status === 401) {
          this.finishLogout();
          return;
        }

        this.logoutError.set('Не вдалося вийти. Перевір з’єднання та спробуй ще раз.');
      },
    });
  }

  // ---- дії ----
  selectRandom(m: Mission): void {
    this.selectedRandomId.set(m.id);
  }

  acceptRandom(): void {
    const m = this.randomOptions().find(x => x.id === this.selectedRandomId());
    if (m) this.accept(m);
  }

  generate(): void {
    const cat = this.category();
    if (!cat) return;
    this.loading.set(true);
    this.requestError.set('');
    this.missionApi
      .getRandomMission({
        category: cat,
        difficulty: this.difficulty(),
      })
      .subscribe({
        next: (mission) => {
          this.generated.set(mission);
          this.loading.set(false);
        },
        error: (error: unknown) => this.handleMissionError(error),
      });
  }

  acceptGenerated(): void {
    const m = this.generated();
    if (m) this.accept(m);
  }

  private accept(m: Mission): void {
    if (this.missionActionLoading()) return;
    if (this.myMissions().some(attempt => attempt.status === 'in_progress')) {
      this.requestError.set('У тебе вже є активна місія. Спочатку заверши її.');
      return;
    }

    this.missionActionLoading.set(true);
    this.requestError.set('');
    this.missionApi.startMission(m.id).subscribe({
      next: (attempt) => {
        this.myMissions.set([attempt]);
        this.missionActionLoading.set(false);
        this.view.set('home');
      },
      error: (error: unknown) => {
        this.missionActionLoading.set(false);
        if (error instanceof HttpErrorResponse && error.status === 409) {
          this.requestError.set('У тебе вже є активна місія. Спочатку заверши її.');
          this.loadSavedMissions();
        } else {
          this.handleMissionError(error);
        }
      },
    });
  }

  completeMission(attemptId: number): void {
    if (this.missionActionLoading()) return;
    this.missionActionLoading.set(true);
    this.missionError.set('');
    this.missionApi.completeMission(attemptId).subscribe({
      next: ({ stats, user_mission }) => {
        this.myMissions.update(list => list.filter(attempt => attempt.id !== attemptId));
        this.recentCompleted.update(list =>
          [user_mission, ...list.filter(attempt => attempt.id !== user_mission.id)].slice(0, 5),
        );
        this.applyStats(stats);
        this.missionActionLoading.set(false);
      },
      error: (error: unknown) => {
        this.missionActionLoading.set(false);
        this.missionError.set(
          error instanceof HttpErrorResponse && error.status === 409
            ? 'Цю місію вже було завершено.'
            : 'Не вдалося завершити місію. Спробуй ще раз.',
        );
      },
    });
  }

  private finishLogout(): void {
    this.authService.endSession();
    void this.router.navigate(['/login']);
  }

  private handleMissionError(error: unknown): void {
    this.loading.set(false);
    const status = error instanceof HttpErrorResponse ? error.status : 0;
    this.requestError.set(
      status === 401
        ? 'Потрібно увійти до акаунта, щоб отримувати місії.'
        : status === 409
          ? 'У тебе вже є активна місія. Спочатку заверши її.'
        : status === 404
          ? 'Для вибраних параметрів немає місії.'
          : status === 0
            ? 'Сервер недоступний. Перевір, чи запущено бекенд.'
            : 'Не вдалося отримати місію. Спробуй ще раз.',
    );
  }
}