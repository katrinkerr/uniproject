import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, timeout } from 'rxjs';

import { AuthService } from './auth.service';
import type { MissionCategory, MissionDifficulty } from './mission-api.service';

export interface QuestionnaireAnswers {
  categories?: MissionCategory[];
  difficulty?: MissionDifficulty;
  [key: string]: unknown;
}

export interface QuestionnaireResponse {
  answers: QuestionnaireAnswers;
  updated_at: string;
}

@Injectable({ providedIn: 'root' })
export class QuestionnaireApiService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly baseUrl = 'http://127.0.0.1:8000/users/me/questionnaire';

  getQuestionnaire(): Observable<QuestionnaireResponse> {
    return this.http.get<QuestionnaireResponse>(this.baseUrl, {
      headers: this.authorizationHeaders(),
    }).pipe(timeout({ first: 15000 }));
  }

  saveQuestionnaire(answers: QuestionnaireAnswers): Observable<QuestionnaireResponse> {
    return this.http.put<QuestionnaireResponse>(this.baseUrl, { answers }, {
      headers: this.authorizationHeaders(),
    }).pipe(timeout({ first: 15000 }));
  }

  private authorizationHeaders(): { Authorization: string } {
    return { Authorization: `Bearer ${this.auth.accessToken() ?? ''}` };
  }
}
