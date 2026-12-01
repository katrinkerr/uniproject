import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { Settings } from './settings';

describe('Settings', () => {
  const authService = {
    getCurrentUser: () => of({ id: 42, email: 'kateryna@example.com' }),
    logout: () => of(void 0),
    endSession: () => undefined,
  };

  beforeEach(async () => {
    localStorage.removeItem('plot-profile:kateryna@example.com');
    localStorage.removeItem('plot-avatar-photo:kateryna@example.com');
    await TestBed.configureTestingModule({
      imports: [Settings],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: authService },
      ],
    }).compileComponents();
  });

  it('should create', () => {
    const fixture = TestBed.createComponent(Settings);
    fixture.detectChanges();

    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should save profile edits and selected avatar locally', () => {
    const fixture = TestBed.createComponent(Settings);
    fixture.detectChanges();
    const settings = fixture.componentInstance;
    settings.name.set('Катерина');
    settings.nickname.set('kateryna');
    settings.avatarId.set('owl');

    settings.saveChanges();

    expect(
      JSON.parse(
        localStorage.getItem('plot-profile:kateryna@example.com') || '{}',
      ),
    ).toEqual({
      name: 'Катерина',
      nickname: 'kateryna',
      avatarId: 'owl',
    });
  });
});
