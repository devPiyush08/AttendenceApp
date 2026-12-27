import { beforeEach, describe, expect, it } from 'vitest';
import { THEME_STORAGE_KEY } from '../../contexts/ThemeContext';

function resolveHydratedTheme(firestoreTheme: 'light' | 'dark'): 'light' | 'dark' {
  const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  return firestoreTheme;
}

describe('theme persistence', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('prefers saved localStorage dark theme over stale Firestore light value', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    expect(resolveHydratedTheme('light')).toBe('dark');
  });

  it('prefers saved localStorage light theme over stale Firestore dark value', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'light');
    expect(resolveHydratedTheme('dark')).toBe('light');
  });

  it('falls back to Firestore theme only when localStorage has no valid preference', () => {
    expect(resolveHydratedTheme('dark')).toBe('dark');
    window.localStorage.setItem(THEME_STORAGE_KEY, 'invalid');
    expect(resolveHydratedTheme('dark')).toBe('dark');
  });
});
