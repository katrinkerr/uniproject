import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { AuthService } from '../../services/auth.service';
import { Questionnaire } from './questionnaire';

const url = 'http://127.0.0.1:8000/users/me/questionnaire';

describe('Questionnaire page — RMG-82', () => {
  let component: Questionnaire;
  let fixture: ComponentFixture<Questionnaire>;
  let auth: AuthService;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Questionnaire],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    auth = TestBed.inject(AuthService);
    auth.startSession('test-token');
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Questionnaire);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    auth.endSession();
  });

  it('treats 404 as an empty first-time questionnaire', () => {
    http.expectOne(url).flush({ detail: 'Questionnaire not completed' }, {
      status: 404,
      statusText: 'Not Found',
    });
    fixture.detectChanges();
    expect(component.loading()).toBe(false);
    expect(component.errorMessage()).toBe('');
    expect(component.canSave()).toBe(false);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Налаштуй персональні місії');
  });

  it('loads saved choices and preserves unrelated answers on save', () => {
    http.expectOne(url).flush({
      answers: { categories: ['sport', 'education'], difficulty: 'medium', goal: 'Try something new' },
      updated_at: '2026-12-13T10:00:00Z',
    });
    expect(component.isSelected('sport')).toBe(true);
    expect(component.difficulty()).toBe('medium');

    component.toggleCategory('sport');
    component.selectDifficulty('easy');
    component.save();
    const request = http.expectOne(url);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({
      answers: { goal: 'Try something new', categories: ['education'], difficulty: 'easy' },
    });
    request.flush({
      answers: request.request.body.answers,
      updated_at: '2026-12-13T11:00:00Z',
    });
    fixture.detectChanges();
    expect(component.saved()).toBe(true);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Інтереси збережено');
  });

  it('does not send a request if no preferences are selected', () => {
    http.expectOne(url).flush({ detail: 'Questionnaire not completed' }, {
      status: 404,
      statusText: 'Not Found',
    });
    component.save();
    expect(component.canSave()).toBe(false);
    http.expectNone(req => req.method === 'PUT');
  });

  it('RMG-71: prevents a second save while the first PUT is pending', () => {
    http.expectOne(url).flush({ detail: 'Not Found' }, {
      status: 404,
      statusText: 'Not Found',
    });
    component.toggleCategory('sport');
    component.save();
    component.save();
    expect(component.saving()).toBe(true);

    const requests = http.match(req => req.method === 'PUT' && req.url === url);
    expect(requests.length).toBe(1);
    requests[0].flush({
      answers: { categories: ['sport'] },
      updated_at: '2026-12-13T12:00:00Z',
    });
    expect(component.saving()).toBe(false);
    expect(component.saved()).toBe(true);
  });

  it('RMG-71: keeps choices editable after the API rejects invalid answers', () => {
    http.expectOne(url).flush({ detail: 'Not Found' }, {
      status: 404,
      statusText: 'Not Found',
    });
    component.toggleCategory('sport');
    component.save();
    http.expectOne(url).flush({ detail: 'Invalid request' }, {
      status: 422,
      statusText: 'Unprocessable Content',
    });

    expect(component.saving()).toBe(false);
    expect(component.saved()).toBe(false);
    expect(component.errorMessage()).toContain('Перевір вибрані параметри');
    expect(component.isSelected('sport')).toBe(true);
  });

  it('reports a server error and keeps the questionnaire editable', () => {
    http.expectOne(url).flush({ detail: 'Questionnaire not completed' }, {
      status: 404,
      statusText: 'Not Found',
    });
    component.toggleCategory('creativity');
    component.save();
    http.expectOne(url).flush({ detail: 'Unauthorized' }, {
      status: 401,
      statusText: 'Unauthorized',
    });
    expect(component.saving()).toBe(false);
    expect(component.saved()).toBe(false);
    expect(component.errorMessage()).toContain('Сесія закінчилася');
  });
});
