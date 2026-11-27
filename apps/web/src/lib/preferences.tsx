'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

export type ThemeMode = 'dark' | 'light';
export type BoardThemeId = 'walnut' | 'forest' | 'slate' | 'violet';

export interface BoardThemePalette {
  readonly id: BoardThemeId;
  readonly name: string;
  readonly light: string;
  readonly dark: string;
}

export const BOARD_THEMES: Record<BoardThemeId, BoardThemePalette> = {
  walnut: { id: 'walnut', name: 'Classic Walnut', light: '#F0D9B5', dark: '#B58863' },
  forest: { id: 'forest', name: 'Forest', light: '#EEEED2', dark: '#769656' },
  slate: { id: 'slate', name: 'Slate', light: '#E2E8F0', dark: '#64748B' },
  violet: { id: 'violet', name: 'Violet', light: '#E9E0FA', dark: '#8B75B5' },
};

export interface UserPreferences {
  readonly theme: ThemeMode;
  readonly boardTheme: BoardThemeId;
  readonly defaultOrientation: 'white' | 'black';
  readonly soundEnabled: boolean;
  readonly showLegalMoves: boolean;
  readonly showCoordinates: boolean;
  readonly animationsEnabled: boolean;
}

const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'dark',
  boardTheme: 'walnut',
  defaultOrientation: 'white',
  soundEnabled: true,
  showLegalMoves: true,
  showCoordinates: true,
  animationsEnabled: true,
};

const STORAGE_KEY = 'chessmuse:preferences:v1';

interface PreferencesContextValue {
  readonly preferences: UserPreferences;
  readonly updatePreference: <K extends keyof UserPreferences>(
    key: K,
    value: UserPreferences[K],
  ) => void;
  readonly resetPreferences: () => void;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cachedSnapshot: UserPreferences = DEFAULT_PREFERENCES;

function parsePreferences(raw: string | null): UserPreferences {
  if (!raw) return DEFAULT_PREFERENCES;
  try {
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      boardTheme:
        parsed.boardTheme && parsed.boardTheme in BOARD_THEMES ? parsed.boardTheme : 'walnut',
      defaultOrientation: parsed.defaultOrientation === 'black' ? 'black' : 'white',
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
      showLegalMoves: typeof parsed.showLegalMoves === 'boolean' ? parsed.showLegalMoves : true,
      showCoordinates: typeof parsed.showCoordinates === 'boolean' ? parsed.showCoordinates : true,
      animationsEnabled:
        typeof parsed.animationsEnabled === 'boolean' ? parsed.animationsEnabled : true,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function getClientSnapshot(): UserPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw !== cachedRaw) {
      cachedRaw = raw;
      cachedSnapshot = parsePreferences(raw);
    }
    return cachedSnapshot;
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function getServerSnapshot(): UserPreferences {
  return DEFAULT_PREFERENCES;
}

function subscribe(callback: () => void): () => void {
  listeners.add(callback);
  const handleStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) callback();
  };
  window.addEventListener('storage', handleStorage);
  return () => {
    listeners.delete(callback);
    window.removeEventListener('storage', handleStorage);
  };
}

function writePreferences(next: UserPreferences): void {
  const serialized = JSON.stringify(next);
  cachedRaw = serialized;
  cachedSnapshot = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, serialized);
  } catch {
    // Ignore storage quota errors in restricted environments.
  }
  for (const listener of listeners) {
    listener();
  }
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const preferences = useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', preferences.theme);
    document.documentElement.setAttribute(
      'data-reduced-motion',
      preferences.animationsEnabled ? 'false' : 'true',
    );
  }, [preferences.animationsEnabled, preferences.theme]);

  const updatePreference = useCallback(
    <K extends keyof UserPreferences>(key: K, value: UserPreferences[K]) => {
      const current = getClientSnapshot();
      writePreferences({ ...current, [key]: value });
    },
    [],
  );

  const resetPreferences = useCallback(() => {
    writePreferences(DEFAULT_PREFERENCES);
  }, []);

  const value = useMemo(
    () => ({ preferences, updatePreference, resetPreferences }),
    [preferences, updatePreference, resetPreferences],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error('usePreferences must be used within PreferencesProvider');
  }
  return ctx;
}
