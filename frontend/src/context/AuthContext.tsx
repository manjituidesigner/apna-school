import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiRequest } from '../services/api';
import { AuthUser, UserType } from '../types/auth';
import { useTheme } from './ThemeContext';

const TOKEN_STORAGE_KEY = 'apna_school_token';
const REFRESH_TOKEN_STORAGE_KEY = 'apna_school_refresh_token';

interface RegisterParentInput {
  schoolCode: string;
  fullName: string;
  email?: string;
  phone?: string;
  password: string;
}

interface SendOtpResponse {
  success: boolean;
  challengeId?: string;
  phone: string;
  isNewUser: boolean;
  resendCooldownSeconds?: number;
  devOtp?: string;
  message: string;
}

interface VerifyOtpInput {
  challengeId?: string;
  phone: string;
  otp: string;
  fullName?: string;
  userType?: UserType;
  schoolCode?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  isLoading: boolean;
  justRegistered: boolean;
  dismissThanks: () => void;
  sendOtp: (phone: string, userType?: UserType) => Promise<SendOtpResponse>;
  verifyOtp: (input: VerifyOtpInput) => Promise<{ isNewUser: boolean }>;
  login: (identifier: string, password: string) => Promise<void>;
  registerParent: (input: RegisterParentInput) => Promise<void>;
  logout: () => Promise<void>;
  hasPermission: (perm: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { applyTheme, resetTheme } = useTheme();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [justRegistered, setJustRegistered] = useState(false);

  async function persistSession(nextToken: string, nextRefresh?: string, nextUser?: AuthUser) {
    await AsyncStorage.setItem(TOKEN_STORAGE_KEY, nextToken);
    if (nextRefresh) {
      await AsyncStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, nextRefresh);
    }
    setToken(nextToken);
    if (nextUser) {
      setUser(nextUser);
      if (nextUser.schoolTheme) {
        applyTheme(nextUser.schoolTheme);
      }
    }
  }

  // Verify stored JWT token (and rotate via refresh token if expired) on every refresh
  useEffect(() => {
    (async () => {
      try {
        const storedToken = await AsyncStorage.getItem(TOKEN_STORAGE_KEY);
        if (storedToken) {
          try {
            const res = await apiRequest<{ user: AuthUser }>('/auth/me', {}, storedToken);
            setToken(storedToken);
            setUser(res.user);
            if (res.user.schoolTheme) {
              applyTheme(res.user.schoolTheme);
            }
            return;
          } catch {
            const storedRefresh = await AsyncStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);
            if (storedRefresh) {
              const rotated = await apiRequest<{
                token: string;
                refreshToken: string;
                user: AuthUser;
              }>('/auth/refresh-token', {
                method: 'POST',
                body: JSON.stringify({ refreshToken: storedRefresh }),
              });
              await persistSession(rotated.token, rotated.refreshToken, rotated.user);
              return;
            }
          }
        }
      } catch {
        await AsyncStorage.multiRemove([TOKEN_STORAGE_KEY, REFRESH_TOKEN_STORAGE_KEY]);
        setToken(null);
        setUser(null);
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  async function sendOtp(phone: string, userType: UserType = 'PARENT'): Promise<SendOtpResponse> {
    return apiRequest<SendOtpResponse>('/auth/request-otp', {
      method: 'POST',
      body: JSON.stringify({ phone, countryCode: '+91', userType }),
    });
  }

  async function verifyOtp(input: VerifyOtpInput): Promise<{ isNewUser: boolean }> {
    const res = await apiRequest<{
      token: string;
      refreshToken?: string;
      user: AuthUser;
      isNewUser: boolean;
    }>('/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    await persistSession(res.token, res.refreshToken, res.user);
    if (res.isNewUser) {
      setJustRegistered(true);
    }
    return { isNewUser: res.isNewUser };
  }

  async function login(identifier: string, password: string) {
    const res = await apiRequest<{ token: string; refreshToken?: string; user: AuthUser }>(
      '/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      }
    );
    await persistSession(res.token, res.refreshToken, res.user);
  }

  async function registerParent(input: RegisterParentInput) {
    const res = await apiRequest<{ token: string; refreshToken?: string; user: AuthUser }>(
      '/auth/register-parent',
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    await persistSession(res.token, res.refreshToken, res.user);
    setJustRegistered(true);
  }

  async function logout() {
    const storedRefresh = await AsyncStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);
    if (storedRefresh) {
      await apiRequest('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: storedRefresh }),
      }).catch(() => {});
    }
    await AsyncStorage.multiRemove([TOKEN_STORAGE_KEY, REFRESH_TOKEN_STORAGE_KEY]);
    await resetTheme();
    setJustRegistered(false);
    setToken(null);
    setUser(null);
  }

  function dismissThanks() {
    setJustRegistered(false);
  }

  function hasPermission(perm: string): boolean {
    if (!user) return false;
    if (user.userType === 'SUPER_ADMIN' || user.userType === 'SCHOOL_SUPER_ADMIN') {
      return true;
    }
    const perms = user.role?.permissions || [];
    return perms.includes('*') || perms.includes(perm);
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        justRegistered,
        dismissThanks,
        sendOtp,
        verifyOtp,
        login,
        registerParent,
        logout,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
