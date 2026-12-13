import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, timeout } from 'rxjs';
import { AuthService } from './auth.service';

export type MissionCategory =
  | 'sport'
  | 'good_deeds'
  | 'mental_health'
  | 'education'
  | 'household'
  | 'creativity';

export type MissionDifficulty = 'easy' | 'medium' | 'hard';

export interface Mission {
  id: number;
  title: string;
  description: string;
  category: MissionCategory;
  difficulty: MissionDifficulty;
  xp: number;
}

export interface RandomMissionFilters {
  category?: MissionCategory;
  difficulty?: MissionDifficulty;
}

export interface ProgressStats {
  total_xp: number;
  level: number;
  xp_in_level: number;
  xp_to_next_level: number;
  completed_missions: number;
  active_missions: number;
  streak_days: number;
}

export interface UserMissionAttempt {
  id: number; // ID конкретної спроби, не ID місії з каталогу
  mission: Mission;
  status: 'in_progress' | 'completed';
  started_at: string;
  completed_at: string | null;
  earned_xp: number;
}

export interface UserMissionList {
  items: UserMissionAttempt[];
}

export interface CompleteMissionResponse {
  user_mission: UserMissionAttempt;
  stats: ProgressStats;
}

export interface UserProfile {
  id: number;
  email: string;
  display_name: string | null;
  nickname: string | null;
  avatar_id: string | null;
  stats: ProgressStats;
  recent_completed_missions: UserMissionAttempt[];
}

@Injectable({ providedIn: 'root' })
export class MissionApiService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);
  private readonly baseUrl = 'http://127.0.0.1:8000';

  getRandomMission(filters: RandomMissionFilters = {}): Observable<Mission> {
    let params = new HttpParams();

    if (filters.category) {
      params = params.set('category', filters.category);
    }
    if (filters.difficulty) {
      params = params.set('difficulty', filters.difficulty);
    }

    const accessToken = this.authService.accessToken();
    const headers = accessToken
      ? { Authorization: `Bearer ${accessToken}` }
      : undefined;

    return this.http
      .get<Mission>(`${this.baseUrl}/missions/random`, { params, headers })
      .pipe(timeout({ first: 15000 }));
  }
  /** Підбирає місію за відповідями анкети поточного користувача. */
  getPersonalizedMission(): Observable<Mission> {
    return this.http
      .get<Mission>(`${this.baseUrl}/missions/personalized`, {
        headers: this.authorizationHeaders(),
      })
      .pipe(timeout({ first: 15000 }));
  }

  /** Створює спробу в SQLite. Відправляємо ID місії з каталогу. */
  startMission(missionId: number): Observable<UserMissionAttempt> {
    return this.http
      .post<UserMissionAttempt>(
        `${this.baseUrl}/users/me/missions`,
        { mission_id: missionId },
        { headers: this.authorizationHeaders() },
      )
      .pipe(timeout({ first: 15000 }));
  }

  /** Завершуємо за ID спроби користувача (НЕ mission.id). */
  completeMission(attemptId: number): Observable<CompleteMissionResponse> {
    return this.http
      .post<CompleteMissionResponse>(
        `${this.baseUrl}/users/me/missions/${attemptId}/complete`,
        null,
        { headers: this.authorizationHeaders() },
      )
      .pipe(timeout({ first: 15000 }));
  }

  /** Відновлюємо розпочаті місії після оновлення сторінки. */
  getMyMissions(status?: 'in_progress' | 'completed'): Observable<UserMissionList> {
    const params = status ? new HttpParams().set('status', status) : new HttpParams();
    return this.http
      .get<UserMissionList>(`${this.baseUrl}/users/me/missions`, {
        headers: this.authorizationHeaders(),
        params,
      })
      .pipe(timeout({ first: 15000 }));
  }

  /** Дані профілю та прогресу, розраховані бекендом. */
  getMyProfile(): Observable<UserProfile> {
    return this.http
      .get<UserProfile>(`${this.baseUrl}/users/me`, {
        headers: this.authorizationHeaders(),
      })
      .pipe(timeout({ first: 15000 }));
  }

  private authorizationHeaders(): { Authorization: string } {
    const token = this.authService.accessToken();
    return { Authorization: `Bearer ${token ?? ''}` };
  }
}
