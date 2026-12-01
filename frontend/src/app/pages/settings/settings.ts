import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { AvatarId } from '../auth.models';
import { AVATARS } from '../avatar.constants';
import { AvatarIconComponent } from '../avatar-icon/avatar-icon.component';
import { AppSidebar } from '../../shared/app-sidebar/app-sidebar';

interface StoredProfile {
  name: string;
  nickname: string;
  avatarId: AvatarId;
}

type EditableField = 'name' | 'nickname' | null;

const PROFILE_STORAGE_PREFIX = 'plot-profile';
const PHOTO_STORAGE_PREFIX = 'plot-avatar-photo';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [AppSidebar, RouterLink, AvatarIconComponent],
  templateUrl: './settings.html',
  styleUrl: './settings.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Settings implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  readonly avatars = AVATARS;
  readonly accountId = signal<number | null>(null);
  readonly email = signal('');
  readonly name = signal('');
  readonly nickname = signal('');
  readonly avatarId = signal<AvatarId>('cat');
  readonly editingField = signal<EditableField>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly loggingOut = signal(false);
  readonly error = signal('');
  readonly notice = signal('');

  ngOnInit(): void {
    this.authService.getCurrentUser().subscribe({
      next: (user) => {
        this.loading.set(false);
        if (!user) {
          this.error.set('Не вдалося завантажити дані акаунта.');
          return;
        }

        this.accountId.set(user.id);
        this.email.set(user.email);
        const profile = this.getStoredProfile(user.email);
        const fallbackName = user.email.split('@')[0];
        this.name.set(profile?.name || fallbackName);
        this.nickname.set(profile?.nickname || fallbackName);
        this.avatarId.set(profile?.avatarId || 'cat');
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.error.set(
          error instanceof HttpErrorResponse && error.status === 401
            ? 'Сеанс завершено. Увійдіть до акаунта ще раз.'
            : 'Не вдалося завантажити дані акаунта.',
        );
      },
    });
  }

  setName(event: Event): void {
    this.name.set((event.target as HTMLInputElement).value);
  }

  setNickname(event: Event): void {
    this.nickname.set((event.target as HTMLInputElement).value);
  }

  editField(field: Exclude<EditableField, null>): void {
    this.editingField.set(field);
    this.notice.set('');
  }

  saveChanges(): void {
    const email = this.email();
    const name = this.name().trim();
    const nickname = this.nickname().trim();
    if (!email || !name || !nickname) {
      this.error.set('Ім’я та нікнейм не можуть бути порожніми.');
      return;
    }

    if (typeof localStorage === 'undefined') {
      this.error.set('Локальне збереження недоступне у цьому середовищі.');
      return;
    }

    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      localStorage.setItem(
        `${PROFILE_STORAGE_PREFIX}:${email.toLowerCase()}`,
        JSON.stringify({
          name,
          nickname,
          avatarId: this.avatarId(),
        } satisfies StoredProfile),
      );
      localStorage.removeItem(`${PHOTO_STORAGE_PREFIX}:${email.toLowerCase()}`);
      this.name.set(name);
      this.nickname.set(nickname);
      this.editingField.set(null);
      this.notice.set('Зміни збережено.');
    } catch {
      this.error.set('Не вдалося зберегти зміни у цьому браузері.');
    } finally {
      this.saving.set(false);
    }
  }

  async copyAccountId(): Promise<void> {
    const id = this.accountId();
    if (id === null) {
      return;
    }

    try {
      await navigator.clipboard.writeText(`#${id}`);
      this.notice.set('ID акаунта скопійовано.');
      this.error.set('');
    } catch {
      this.error.set('Не вдалося скопіювати ID акаунта.');
    }
  }

  logout(): void {
    this.loggingOut.set(true);
    this.error.set('');
    this.authService.logout().subscribe({
      next: () => this.finishLogout(),
      error: (error: unknown) => {
        this.loggingOut.set(false);
        if (error instanceof HttpErrorResponse && error.status === 401) {
          this.finishLogout();
          return;
        }

        this.error.set('Не вдалося вийти. Перевірте з’єднання та спробуйте ще раз.');
      },
    });
  }

  private finishLogout(): void {
    this.authService.endSession();
    void this.router.navigate(['/login']);
  }

  private getStoredProfile(email: string): StoredProfile | null {
    if (typeof localStorage === 'undefined') {
      return null;
    }

    try {
      const value: unknown = JSON.parse(
        localStorage.getItem(`${PROFILE_STORAGE_PREFIX}:${email.toLowerCase()}`) ||
          'null',
      );
      if (!value || typeof value !== 'object') {
        return null;
      }

      if (
        !('name' in value) ||
        typeof value.name !== 'string' ||
        !('nickname' in value) ||
        typeof value.nickname !== 'string' ||
        !('avatarId' in value)
      ) {
        return null;
      }

      const avatarId = this.avatars.find(({ id }) => id === value.avatarId)?.id;
      if (!avatarId) {
        return null;
      }

      return {
        name: value.name,
        nickname: value.nickname,
        avatarId,
      };
    } catch {
      return null;
    }
  }
}
