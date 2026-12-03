import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_THEME, ThemeColors } from '../constants/theme';
import { apiRequest } from '../services/api';

const THEME_STORAGE_KEY = 'apna_school_theme_override';

interface ThemeContextValue {
  theme: ThemeColors;
  applyTheme: (override: Partial<ThemeColors>) => void;
  saveSchoolTheme: (override: Partial<ThemeColors>, token: string) => Promise<void>;
  resetTheme: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<ThemeColors>(DEFAULT_THEME);

  useEffect(() => {
    (async () => {
      try {
        const stored = await AsyncStorage.getItem(THEME_STORAGE_KEY);
        if (stored) {
          const parsed = JSON.parse(stored) as Partial<ThemeColors>;
          setTheme({ ...DEFAULT_THEME, ...parsed });
        }
      } catch {
        // Ignore corrupt stored theme
      }
    })();
  }, []);

  function applyTheme(override: Partial<ThemeColors>) {
    const merged = { ...DEFAULT_THEME, ...override };
    setTheme(merged);
    AsyncStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(override)).catch(() => {});
  }

  async function saveSchoolTheme(override: Partial<ThemeColors>, token: string) {
    const res = await apiRequest<{ theme: Partial<ThemeColors> }>(
      '/schools/theme',
      {
        method: 'PATCH',
        body: JSON.stringify({ theme: override }),
      },
      token
    );
    applyTheme(res.theme || override);
  }

  async function resetTheme() {
    setTheme(DEFAULT_THEME);
    await AsyncStorage.removeItem(THEME_STORAGE_KEY);
  }

  return (
    <ThemeContext.Provider value={{ theme, applyTheme, saveSchoolTheme, resetTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return ctx;
}
