import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { AppSidebar } from '../../shared/app-sidebar/app-sidebar';
import {
  MissionApiService,
  MissionCategory,
  ProgressStats,
  UserMissionAttempt,
} from '../../services/mission-api.service';
import { AvatarId } from '../auth.models';
import { AvatarIconComponent } from '../avatar-icon/avatar-icon.component';

interface Stat {
  icon: string;
  value: number;
  label: string;
  tone: 'fire' | 'friends' | 'done';
}

interface ProfileMission {
  id: number;
  category: string;
  categoryTone: 'sport' | 'creative';
  title: string;
  xp: number;
}

interface Friend {
  name: string;
  handle: string;
  level: number;
  avatarId: AvatarId;
}

interface StoredProfile {
  name: string;
  nickname: string;
  avatarId: AvatarId;
}

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [AppSidebar, AvatarIconComponent],
  templateUrl: './profile.html',
  styleUrl: './profile.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Profile implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly missionApi = inject(MissionApiService);
  private readonly router = inject(Router);
  private profileEmail = '';

  readonly user = signal({
    name: 'Користувач',
    handle: '@user',
    level: 1,
    xp: 0,
    totalXp: 0,
    xpMax: 500,
    avatar: 'K',
    avatarId: 'cat' as AvatarId,
    photoUrl: '' as string,
  });
  readonly profileLoading = signal(true);
  readonly profileError = signal('');
  readonly missionLoading = signal(true);
  readonly missionError = signal('');
  readonly avatarError = signal('');
  readonly completingMission = signal<number | null>(null);

  readonly progress = computed(() => {
    const { xp, xpMax } = this.user();
    return Math.min(100, Math.max(0, (xp / Math.max(1, xpMax)) * 100));
  });
  readonly xpToNextLevel = computed(() =>
    Math.max(0, this.user().xpMax - this.user().xp),
  );

  readonly stats = signal<Stat[]>([
    { icon: '🔥', value: 0, label: 'Днів поспіль', tone: 'fire' },
    { icon: '👥', value: 0, label: 'Друзі', tone: 'friends' },
    { icon: '✔', value: 0, label: 'Виконаних місій', tone: 'done' },
  ]);

  readonly missions = signal<ProfileMission[]>([]);
  readonly recentCompleted = signal<ProfileMission[]>([]);

  // No friends API yet; do not show sample accounts as real friends.
  readonly friends = signal<Friend[]>([]);

  ngOnInit(): void {
    this.loadProfile();
    this.loadMissions();
  }

  private loadProfile(): void {
    this.profileLoading.set(true);
    this.profileError.set('');
    this.missionApi.getMyProfile().subscribe({
      next: (profile) => {
        this.profileEmail = profile.email;
        const fallbackName = profile.email.split('@')[0];
        const stored = this.getStoredProfile(profile.email);
        const name = profile.display_name || stored?.name || fallbackName;
        const nickname = profile.nickname || stored?.nickname || fallbackName;
        const avatarId = profile.avatar_id || stored?.avatarId;
        const validAvatar = this.validAvatarId(avatarId) ?? 'cat';

        this.user.update((user) => ({
          ...user,
          name,
          handle: `@${nickname}`,
          avatar: name.charAt(0).toUpperCase(),
          avatarId: validAvatar,
          photoUrl: this.getStoredPhoto(profile.email),
        }));
        this.applyStats(profile.stats);
        this.recentCompleted.set(
          profile.recent_completed_missions.map((attempt) => this.toProfileMission(attempt)),
        );
        this.profileLoading.set(false);
      },
      error: (error: unknown) => {
        this.profileLoading.set(false);
        this.profileError.set(
          error instanceof HttpErrorResponse && error.status === 401
            ? 'Сеанс завершено. Увійдіть до акаунта ще раз.'
            : 'Не вдалося завантажити дані профілю.',
        );
      },
    });
  }

  private applyStats(stats: ProgressStats): void {
    this.user.update((user) => ({
      ...user,
      level: stats.level,
      xp: stats.xp_in_level,
      xpMax: stats.xp_in_level + stats.xp_to_next_level,
      totalXp: stats.total_xp,
    }));
    this.stats.set([
      { icon: '🔥', value: stats.streak_days, label: 'Днів поспіль', tone: 'fire' },
      { icon: '👥', value: this.friends().length, label: 'Друзі', tone: 'friends' },
      { icon: '✔', value: stats.completed_missions, label: 'Виконаних місій', tone: 'done' },
    ]);
  }

  private validAvatarId(id: string | null | undefined): AvatarId | null {
    if (!id) return null;
    const known: AvatarId[] = ['fox', 'cat', 'owl', 'bear', 'rabbit', 'wolf'];
    return known.find((avatar) => avatar === id) ?? null;
  }

  private loadMissions(): void {
    this.missionLoading.set(true);
    this.missionError.set('');
    this.missionApi.getMyMissions('in_progress').subscribe({
      next: (response) => {
        this.missions.set(response.items.map((attempt) => this.toProfileMission(attempt)));
        this.missionLoading.set(false);
      },
      error: () => {
        this.missionLoading.set(false);
        this.missionError.set('Не вдалося завантажити активні місії.');
      },
    });
  }

  private toProfileMission(attempt: UserMissionAttempt): ProfileMission {
    return {
      id: attempt.id, // ID спроби — ним завершуємо місію
      category: this.categoryLabel(attempt.mission.category),
      categoryTone: attempt.mission.category === 'sport' ? 'sport' : 'creative',
      title: attempt.mission.title,
      xp: attempt.mission.xp,
    };
  }

  private categoryLabel(category: MissionCategory): string {
    const labels: Record<MissionCategory, string> = {
      sport: 'Спорт',
      good_deeds: 'Добрі справи',
      mental_health: 'Ментальне здоров’я',
      education: 'Навчання',
      household: 'Побут',
      creativity: 'Творчість',
    };
    return labels[category];
  }

  categoryIcon(category: string): string {
    const icons: Record<string, string> = {
      Спорт: '🚴',
      'Добрі справи': '🤝',
      'Ментальне здоров’я': '🧠',
      Навчання: '📖',
      Побут: '🏠',
      Творчість: '🎨',
    };
    return icons[category] || '★';
  }

  completeMission(id: number): void {
    if (this.completingMission() !== null) return;
    this.completingMission.set(id);
    this.missionError.set('');
    this.missionApi.completeMission(id).subscribe({
      next: ({ stats, user_mission }) => {
        this.recentCompleted.update((list) =>
          [this.toProfileMission(user_mission), ...list].slice(0, 5),
        );
        this.missions.update((items) => items.filter((item) => item.id !== id));
        this.applyStats(stats);
        this.completingMission.set(null);
      },
      error: (error: unknown) => {
        this.completingMission.set(null);
        this.missionError.set(
          error instanceof HttpErrorResponse && error.status === 409
            ? 'Місію вже завершено. Онови сторінку.'
            : 'Не вдалося завершити місію. Спробуй ще раз.',
        );
      },
    });
  }

  startSurvey(): void {
    void this.router.navigate(['/']);
  }

  openSettings(): void {
    void this.router.navigate(['/settings']);
  }

  addFriend(): void {
    // TODO: відкрити діалог додавання друга
  }

  editAvatar(input: HTMLInputElement): void {
    input.click();
  }

  onAvatarSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return;
    }

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      this.avatarError.set('Оберіть зображення у форматі JPG, PNG або WebP.');
      input.value = '';
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      this.avatarError.set('Розмір фото не може перевищувати 2 МБ.');
      input.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const photoUrl = String(reader.result);
      this.user.update((user) => ({ ...user, photoUrl }));
      this.saveStoredPhoto(photoUrl);
      this.avatarError.set('');
    };
    reader.onerror = () => {
      this.avatarError.set('Не вдалося прочитати обране фото.');
    };
    reader.readAsDataURL(file);
  }

  avatarLabel(): string {
    const labels: Record<AvatarId, string> = {
      fox: 'Лисиця',
      cat: 'Кіт',
      owl: 'Сова',
      bear: 'Ведмідь',
      rabbit: 'Кролик',
      wolf: 'Вовк',
    };
    return labels[this.user().avatarId];
  }

  private getStoredProfile(email: string): StoredProfile | null {
    if (typeof localStorage === 'undefined') {
      return null;
    }

    try {
      const stored = localStorage.getItem(
        `plot-profile:${email.toLowerCase()}`,
      );
      return stored ? JSON.parse(stored) as StoredProfile : null;
    } catch {
      return null;
    }
  }

  private getStoredPhoto(email: string): string {
    if (typeof localStorage === 'undefined') {
      return '';
    }

    return localStorage.getItem(`plot-avatar-photo:${email.toLowerCase()}`) || '';
  }

  private saveStoredPhoto(photoUrl: string): void {
    if (typeof localStorage === 'undefined' || !this.profileEmail) {
      return;
    }

    try {
      localStorage.setItem(
        `plot-avatar-photo:${this.profileEmail.toLowerCase()}`,
        photoUrl,
      );
    } catch {
      this.avatarError.set(
        'Фото занадто велике для локального збереження.',
      );
    }
  }
}