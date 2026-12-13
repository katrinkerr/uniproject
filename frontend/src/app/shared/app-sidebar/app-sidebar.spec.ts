import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { AppSidebar } from './app-sidebar';

describe('AppSidebar — RMG-88', () => {
  it('keeps working navigation without a broken friends link', async () => {
    await TestBed.configureTestingModule({
      imports: [AppSidebar],
      providers: [provideRouter([])],
    }).compileComponents();

    const fixture = TestBed.createComponent(AppSidebar);
    fixture.componentInstance.activePage = 'home';
    fixture.detectChanges();

    const links = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLAnchorElement>('a'),
    );
    expect(links.length).toBe(2);
    expect(links.map(link => link.getAttribute('href'))).toEqual(['/home', '/profile']);
    expect(links.some(link => link.textContent?.includes('Друзі'))).toBe(false);
  });
});
