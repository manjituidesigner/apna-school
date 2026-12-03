import React, { createContext, useCallback, useContext, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CheckCircle2, AlertCircle, Info } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { FONT_FAMILY, RADIUS, SHADOWS, SPACING } from '../../theme/tokens';

type ToastType = 'success' | 'error' | 'info';

interface ToastState {
  message: string;
  type: ToastType;
}

interface ToastContextValue {
  showToast: (message: string, type?: ToastType) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const { theme } = useTheme();
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((message: string, type: ToastType = 'info') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 3200);
  }, []);

  const bgMap: Record<ToastType, string> = {
    success: theme.successLight,
    error: theme.dangerLight,
    info: theme.primaryLight,
  };

  const fgMap: Record<ToastType, string> = {
    success: theme.success,
    error: theme.danger,
    info: theme.primaryDark,
  };

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toast ? (
        <View style={styles.overlay} pointerEvents="none">
          <View
            style={[
              styles.toast,
              { backgroundColor: bgMap[toast.type], borderColor: fgMap[toast.type] },
              SHADOWS.elevated,
            ]}
          >
            {toast.type === 'success' ? (
              <CheckCircle2 size={18} color={fgMap[toast.type]} />
            ) : toast.type === 'error' ? (
              <AlertCircle size={18} color={fgMap[toast.type]} />
            ) : (
              <Info size={18} color={fgMap[toast.type]} />
            )}
            <Text style={[styles.text, { color: fgMap[toast.type] }]}>{toast.message}</Text>
          </View>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    bottom: 24,
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 999,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    maxWidth: 420,
  },
  text: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 13,
    flexShrink: 1,
  },
});
