import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { RegisterComponent } from './reg';

describe('RegisterComponent', () => {
  let fixture: ComponentFixture<RegisterComponent>;
  let httpTestingController: HttpTestingController;
  let router: Router;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RegisterComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(RegisterComponent);
    httpTestingController = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    await fixture.whenStable();
  });

  afterEach(() => httpTestingController.verify());

  it('should create', () => {
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('blocks registration when password confirmation does not match', () => {
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    const fill = (id: string, value: string) => {
      const field = page.querySelector<HTMLInputElement>(id)!;
      field.value = value;
      field.dispatchEvent(new Event('input'));
    };
    fill('#email', 'andrii@example.com');
    fill('#password', 'MyPassword123!');
    fill('#confirmPassword', 'Different123!');
    page.querySelector<HTMLButtonElement>('button.auth-button[type="button"]')!.click();
    fixture.detectChanges();

    expect(page.textContent).toContain('Паролі не збігаються');
    expect(page.querySelector('#confirmPassword')).not.toBeNull();
    httpTestingController.expectNone('http://127.0.0.1:8000/auth/register');
  });

  it('shows and hides passwords independently during registration', () => {
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    const password = page.querySelector<HTMLInputElement>('#password')!;
    const confirmation = page.querySelector<HTMLInputElement>('#confirmPassword')!;
    const showPassword = page.querySelector<HTMLButtonElement>(
      '[aria-label="Показати пароль"]',
    )!;
    showPassword.click();
    fixture.detectChanges();
    expect(password.type).toBe('text');
    expect(confirmation.type).toBe('password');

    page.querySelector<HTMLButtonElement>(
      '[aria-label="Показати підтвердження пароля"]',
    )!.click();
    fixture.detectChanges();
    expect(confirmation.type).toBe('text');
  });

  it('should register and automatically log in', () => {
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    fixture.detectChanges();
    fillRegistrationForm(fixture);

    const request = httpTestingController.expectOne('http://127.0.0.1:8000/auth/register');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      email: 'andrii@example.com',
      password: 'MyPassword123!',
    });
    request.flush({ id: 1, email: 'andrii@example.com' }, { status: 201, statusText: 'Created' });

    // Registration flow now logs in automatically before opening the dashboard.
    const loginRequest = httpTestingController.expectOne('http://127.0.0.1:8000/auth/login');
    expect(loginRequest.request.body).toEqual({
      email: 'andrii@example.com',
      password: 'MyPassword123!',
    });
    loginRequest.flush({ access_token: 'test-token', token_type: 'bearer' });
    expect(navigateSpy).toHaveBeenCalledWith(['/home']);
  });

  it('should show a clear error when the registration server is unavailable', () => {
    fixture.detectChanges();
    fillRegistrationForm(fixture);

    const request = httpTestingController.expectOne('http://127.0.0.1:8000/auth/register');
    request.error(new ProgressEvent('error'));

    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'Сервер реєстрації недоступний',
    );
    expect(element.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(false);
  });
});

function fillRegistrationForm(fixture: ComponentFixture<RegisterComponent>): void {
  const element = fixture.nativeElement as HTMLElement;
  const enterValue = (selector: string, value: string) => {
    const input = element.querySelector<HTMLInputElement>(selector);
    if (!input) {
      throw new Error(`Missing input: ${selector}`);
    }

    input.value = value;
    input.dispatchEvent(new Event('input'));
  };

  enterValue('#email', 'andrii@example.com');
  enterValue('#password', 'MyPassword123!');
  enterValue('#confirmPassword', 'MyPassword123!');
  element.querySelector<HTMLButtonElement>('button.auth-button[type="button"]')?.click();
  fixture.detectChanges();
  element.querySelector<HTMLButtonElement>('[role="radio"]')?.click();
  enterValue('#name', 'Andrii');
  enterValue('#nickname', 'andrii_1');
  fixture.detectChanges();
  element.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
}
