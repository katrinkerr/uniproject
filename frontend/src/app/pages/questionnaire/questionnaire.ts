import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import type { MissionCategory, MissionDifficulty } from '../../services/mission-api.service';
import {
  QuestionnaireAnswers,
  QuestionnaireApiService,
} from '../../services/questionnaire-api.service';

const CATEGORIES: { id: MissionCategory; name: string; icon: string }[] = [
  { id: 'sport', name: 'Спорт', icon: '🚴' },
  { id: 'education', name: 'Освіта', icon: '📖' },
  { id: 'creativity', name: 'Творчість', icon: '🎨' },
  { id: 'household', name: 'Побут', icon: '🏠' },
  { id: 'mental_health', name: 'Ментальне здоров’я', icon: '💜' },
  { id: 'good_deeds', name: 'Добрі справи', icon: '🤝' },
];

const DIFFICULTIES: { id: MissionDifficulty; name: string }[] = [
  { id: 'easy', name: 'Легка' },
  { id: 'medium', name: 'Середня' },
  { id: 'hard', name: 'Складна' },
];

@Component({
  selector: 'app-questionnaire',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './questionnaire.html',
  styleUrl: './questionnaire.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Questionnaire implements OnInit {
  private readonly api = inject(QuestionnaireApiService);

  readonly categories = CATEGORIES;
  readonly difficulties = DIFFICULTIES;
  readonly selectedCategories = signal<MissionCategory[]>([]);
  readonly difficulty = signal<MissionDifficulty | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly saved = signal(false);
  readonly errorMessage = signal('');
  readonly savedMessage = signal('');
  readonly canSave = computed(
    () => this.selectedCategories().length > 0 || this.difficulty() !== null,
  );

  // PUT replaces the whole questionnaire. Retain future answers that this screen does not edit.
  private existingAnswers: QuestionnaireAnswers = {};

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.errorMessage.set('');
    this.api.getQuestionnaire().subscribe({
      next: (response) => {
        this.existingAnswers = response.answers;
        const categories = response.answers.categories;
        this.selectedCategories.set(
          Array.isArray(categories)
            ? CATEGORIES.filter(option => categories.includes(option.id)).map(option => option.id)
            : [],
        );
        const difficulty = response.answers.difficulty;
        this.difficulty.set(
          DIFFICULTIES.find(option => option.id === difficulty)?.id ?? null,
        );
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        if (error instanceof HttpErrorResponse && error.status === 404) {
          // First visit: an empty questionnaire is expected.
          return;
        }
        this.errorMessage.set(this.errorText(error, 'завантажити'));
      },
    });
  }

  isSelected(category: MissionCategory): boolean {
    return this.selectedCategories().includes(category);
  }

  toggleCategory(category: MissionCategory): void {
    this.saved.set(false);
    this.savedMessage.set('');
    this.selectedCategories.update(current =>
      current.includes(category)
        ? current.filter(item => item !== category)
        : [...current, category],
    );
  }

  selectDifficulty(value: MissionDifficulty | null): void {
    this.saved.set(false);
    this.savedMessage.set('');
    this.difficulty.set(value);
  }

  save(): void {
    if (!this.canSave() || this.loading() || this.saving()) return;

    // Remove prior preferences first, so clearing a choice really clears it on the server.
    const answers: QuestionnaireAnswers = { ...this.existingAnswers };
    delete answers['categories'];
    delete answers['difficulty'];
    if (this.selectedCategories().length > 0) {
      answers.categories = [...this.selectedCategories()];
    }
    if (this.difficulty() !== null) {
      answers.difficulty = this.difficulty()!;
    }

    this.saving.set(true);
    this.errorMessage.set('');
    this.savedMessage.set('');
    this.api.saveQuestionnaire(answers).subscribe({
      next: (response) => {
        this.existingAnswers = response.answers;
        this.saving.set(false);
        this.saved.set(true);
        this.savedMessage.set('Інтереси збережено. Тепер можна отримати персональну місію!');
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.saved.set(false);
        this.errorMessage.set(this.errorText(error, 'зберегти'));
      },
    });
  }

  private errorText(error: unknown, action: string): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 401) return 'Сесія закінчилася. Увійди до акаунта знову.';
      if (error.status === 0) return 'Не вдалося з’єднатися із сервером FastAPI.';
      if (error.status === 422) return 'Перевір вибрані параметри анкети.';
    }
    return `Не вдалося ${action} анкету. Спробуй ще раз.`;
  }
}
