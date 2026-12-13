import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';

import { AuthService } from '../../services/auth.service';
import { authGuard, guestGuard } from './auth.guard';

describe('Route access — RMG-71', () => {
  let auth: AuthService;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideRouter([])],
    });
    auth = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    auth.endSession();
  });

  afterEach(() => auth.endSession());

  function checkGuard(guard: typeof authGuard): boolean | UrlTree {
    return TestBed.runInInjectionContext(() =>
      guard({} as ActivatedRouteSnapshot, { url: '/profile' } as RouterStateSnapshot),
    ) as boolean | UrlTree;
  }

  it('sends unauthenticated visitors to login from protected pages', () => {
    const result = checkGuard(authGuard);
    expect(result instanceof UrlTree).toBe(true);
    expect(router.serializeUrl(result as UrlTree)).toBe('/login');
  });

  it('allows a signed-in user to open protected pages', () => {
    auth.startSession('valid-token');
    expect(checkGuard(authGuard)).toBe(true);
  });

  it('allows visitors to open the login and registration pages', () => {
    expect(checkGuard(guestGuard)).toBe(true);
  });

  it('redirects signed-in users away from guest-only pages', () => {
    auth.startSession('valid-token');
    const result = checkGuard(guestGuard);
    expect(result instanceof UrlTree).toBe(true);
    expect(router.serializeUrl(result as UrlTree)).toBe('/home');
  });
});
