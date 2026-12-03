export type UserType = 'SUPER_ADMIN' | 'SCHOOL_SUPER_ADMIN' | 'PARENT' | 'STAFF' | 'STUDENT';

export interface ThemeConfig {
  primary?: string;
  primaryDark?: string;
  primaryLight?: string;
  headerBg?: string;
  headerText?: string;
  buttonBg?: string;
  buttonText?: string;
  background?: string;
  surface?: string;
  text?: string;
  textMuted?: string;
}

export interface TenantContext {
  schoolId: string;
  schoolCode: string;
  schoolName: string;
  themeConfig: ThemeConfig;
}

export interface ApiHealthResponse {
  status: 'ok' | 'degraded';
  version: string;
  database: 'connected' | 'disconnected';
  timestamp: string;
}
