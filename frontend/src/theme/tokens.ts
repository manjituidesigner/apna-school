import { Platform } from 'react-native';

export interface ThemeColors {
  primary: string;
  primaryDark: string;
  primaryLight: string;
  navy: string;
  headerBg: string;
  headerText: string;
  buttonBg: string;
  buttonText: string;
  background: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  text: string;
  textMuted: string;
  success: string;
  successLight: string;
  warning: string;
  warningLight: string;
  danger: string;
  dangerLight: string;
  purple: string;
  purpleLight: string;
  teal: string;
  tealLight: string;
}

export const DEFAULT_THEME: ThemeColors = {
  primary: '#2563EB',
  primaryDark: '#1D4ED8',
  primaryLight: '#EFF6FF',
  navy: '#172554',
  headerBg: '#FFFFFF',
  headerText: '#111827',
  buttonBg: '#2563EB',
  buttonText: '#FFFFFF',
  background: '#F5F6FA',
  surface: '#FFFFFF',
  surfaceMuted: '#F9FAFB',
  border: '#E5E7EB',
  text: '#111827',
  textMuted: '#6B7280',
  success: '#16A34A',
  successLight: '#DCFCE7',
  warning: '#F59E0B',
  warningLight: '#FEF3C7',
  danger: '#EF4444',
  dangerLight: '#FEE2E2',
  purple: '#7C3AED',
  purpleLight: '#F3E8FF',
  teal: '#0EA5E9',
  tealLight: '#E0F2FE',
};

export const FONT_FAMILY = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semiBold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

export const TYPOGRAPHY = {
  pageHeading: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.4,
  },
  sectionHeading: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 20,
    lineHeight: 28,
    letterSpacing: -0.2,
  },
  cardHeading: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 17,
    lineHeight: 24,
  },
  subheading: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: 14,
    lineHeight: 20,
  },
  body: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: 15,
    lineHeight: 22,
  },
  label: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: 13,
    lineHeight: 18,
  },
  secondary: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: 12,
    lineHeight: 16,
  },
  button: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 15,
    lineHeight: 20,
  },
} as const;

export const SPACING = {
  xs: 6,
  sm: 10,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 30,
} as const;

export const RADIUS = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 999,
} as const;

export const SHADOWS = {
  card: Platform.select({
    web: {
      boxShadow: '0 2px 10px rgba(17, 24, 39, 0.04)',
    } as any,
    ios: {
      shadowColor: '#111827',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.05,
      shadowRadius: 8,
    },
    android: {
      elevation: 2,
    },
    default: {},
  }),
  elevated: Platform.select({
    web: {
      boxShadow: '0 10px 25px rgba(17, 24, 39, 0.08)',
    } as any,
    ios: {
      shadowColor: '#111827',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.1,
      shadowRadius: 14,
    },
    android: {
      elevation: 6,
    },
    default: {},
  }),
};

export const BREAKPOINTS = {
  tablet: 768,
  desktop: 1024,
} as const;
