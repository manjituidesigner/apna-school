import { Platform } from 'react-native';

function normalizeApiBase(raw: string): string {
  const cleaned = raw.trim().replace(/\/+$/, '');
  if (cleaned.endsWith('/api/v1') || cleaned.endsWith('/api')) {
    return cleaned;
  }
  return `${cleaned}/api/v1`;
}

function resolveBaseUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL;
  if (envUrl) {
    const normalized = normalizeApiBase(envUrl);
    if (Platform.OS === 'android' && normalized.includes('localhost')) {
      return normalized.replace('localhost', '10.0.2.2');
    }
    return normalized;
  }
  return Platform.OS === 'android'
    ? 'http://10.0.2.2:5000/api/v1'
    : 'http://localhost:5000/api/v1';
}

export const API_BASE_URL = resolveBaseUrl();

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(data.message || 'Something went wrong', response.status);
  }

  return data as T;
}
