import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiRequest } from '../services/api';
import { AuthUser } from '../types/auth';
import { useTheme } from './ThemeContext';

const TOKEN_STORAGE_KEY = 'apna_school_token';

interface RegisterParentInput {
  schoolCode: string;
  fullName: string;
  email?: string;
  phone?: string;
  password: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  isLoading: boolean;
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

  useEffect(() => {
    (async () => {
      try {
        const storedToken = await AsyncStorage.getItem(TOKEN_STORAGE_KEY);
        if (storedToken) {
          const res = await apiRequest<{ user: AuthUser }>('/auth/me', {}, storedToken);
          setToken(storedToken);
          setUser(res.user);
          if (res.user.schoolTheme) {
            applyTheme(res.user.schoolTheme);
          }
        }
      } catch {
        await AsyncStorage.removeItem(TOKEN_STORAGE_KEY);
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  async function login(identifier: string, password: string) {
    const res = await apiRequest<{ token: string; user: AuthUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    });
    await AsyncStorage.setItem(TOKEN_STORAGE_KEY, res.token);
    setToken(res.token);
    setUser(res.user);
    if (res.user.schoolTheme) {
      applyTheme(res.user.schoolTheme);
    }
  }

  async function registerParent(input: RegisterParentInput) {
    const res = await apiRequest<{ token: string; user: AuthUser }>('/auth/register-parent', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    await AsyncStorage.setItem(TOKEN_STORAGE_KEY, res.token);
    setToken(res.token);
    setUser(res.user);
    if (res.user.schoolTheme) {
      applyTheme(res.user.schoolTheme);
    }
  }

  async function logout() {
    await AsyncStorage.removeItem(TOKEN_STORAGE_KEY);
    await resetTheme();
    setToken(null);
    setUser(null);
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
      value={{ user, token, isLoading, login, registerParent, logout, hasPermission }}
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
