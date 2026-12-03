import {
  DEFAULT_THEME,
  FONT_FAMILY,
  RADIUS,
  SHADOWS,
  SPACING,
  ThemeColors,
  TYPOGRAPHY,
} from '../theme/tokens';

export type { ThemeColors };
export { DEFAULT_THEME, FONT_FAMILY, RADIUS, SHADOWS, SPACING, TYPOGRAPHY };
export const COLORS = DEFAULT_THEME;

export const THEME_PRESETS: { name: string; colors: Partial<ThemeColors> }[] = [
  {
    name: 'Royal Blue',
    colors: {
      primary: '#2563EB',
      primaryDark: '#1D4ED8',
      primaryLight: '#EFF6FF',
      headerBg: '#FFFFFF',
      headerText: '#111827',
      buttonBg: '#2563EB',
      buttonText: '#FFFFFF',
    },
  },
  {
    name: 'Emerald Green',
    colors: {
      primary: '#16A34A',
      primaryDark: '#15803D',
      primaryLight: '#DCFCE7',
      headerBg: '#FFFFFF',
      headerText: '#111827',
      buttonBg: '#16A34A',
      buttonText: '#FFFFFF',
    },
  },
  {
    name: 'Royal Purple',
    colors: {
      primary: '#7C3AED',
      primaryDark: '#6D28D9',
      primaryLight: '#F3E8FF',
      headerBg: '#FFFFFF',
      headerText: '#111827',
      buttonBg: '#7C3AED',
      buttonText: '#FFFFFF',
    },
  },
  {
    name: 'Ocean Teal',
    colors: {
      primary: '#0EA5E9',
      primaryDark: '#0284C7',
      primaryLight: '#E0F2FE',
      headerBg: '#FFFFFF',
      headerText: '#111827',
      buttonBg: '#0EA5E9',
      buttonText: '#FFFFFF',
    },
  },
  {
    name: 'Navy Corporate',
    colors: {
      primary: '#172554',
      primaryDark: '#0F172A',
      primaryLight: '#E0E7FF',
      headerBg: '#172554',
      headerText: '#FFFFFF',
      buttonBg: '#172554',
      buttonText: '#FFFFFF',
    },
  },
];
