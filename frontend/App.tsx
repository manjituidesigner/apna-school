import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { CheckCircle2 } from 'lucide-react-native';
import { AppShell, AppTab } from './src/components/layout/AppShell';
import { ModalDialog, ToastProvider } from './src/components/ui';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { RolesScreen } from './src/screens/RolesScreen';
import { SchoolsScreen } from './src/screens/SchoolsScreen';
import { ThemeSettingsScreen } from './src/screens/ThemeSettingsScreen';
import { UsersScreen } from './src/screens/UsersScreen';
import { SPACING, TYPOGRAPHY } from './src/theme/tokens';

function MainApp() {
  const { user, isLoading, hasPermission, justRegistered, dismissThanks } = useAuth();
  const { theme } = useTheme();
  const [activeTab, setActiveTab] = useState<AppTab>('home');

  // Strict route guard: never allow any URL path without verified JWT session
  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && !isLoading && !user) {
      if (window.location.pathname !== '/') {
        window.history.replaceState(null, '', '/');
      }
    }
  }, [isLoading, user]);

  if (isLoading) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.primary} />
        <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted }]}>
          Verifying session...
        </Text>
      </View>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  const allowedTabs: AppTab[] = ['home'];
  if (user.userType === 'SUPER_ADMIN') allowedTabs.push('schools');
  if (user.userType !== 'SUPER_ADMIN' && hasPermission('roles:manage')) allowedTabs.push('roles');
  if (hasPermission('users:read')) allowedTabs.push('users');
  if (user.userType === 'SCHOOL_SUPER_ADMIN') allowedTabs.push('theme');

  const currentTab: AppTab = allowedTabs.includes(activeTab) ? activeTab : 'home';

  return (
    <>
      <AppShell activeTab={currentTab} onSelectTab={setActiveTab}>
        {currentTab === 'home' && <DashboardScreen onNavigate={setActiveTab} />}
        {currentTab === 'schools' && <SchoolsScreen />}
        {currentTab === 'roles' && <RolesScreen />}
        {currentTab === 'users' && <UsersScreen />}
        {currentTab === 'theme' && <ThemeSettingsScreen />}
      </AppShell>

      <ModalDialog
        visible={justRegistered}
        title="Thanks for Registering!"
        subtitle="Your account has been created and saved securely."
        onClose={dismissThanks}
        confirmLabel="Continue to Dashboard"
        onConfirm={dismissThanks}
      >
        <View style={styles.thanksBox}>
          <CheckCircle2 size={36} color={theme.success} />
          <Text style={[TYPOGRAPHY.body, { color: theme.text, textAlign: 'center' }]}>
            Welcome, {user.fullName}! Your {user.role.name} account is now active and you will stay
            signed in until you log out.
          </Text>
        </View>
      </ModalDialog>
    </>
  );
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
    },
  },
});

export default function App() {
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  if (!fontsLoaded) {
    return (
      <View style={[styles.center, { backgroundColor: '#F5F6FA' }]}>
        <ActivityIndicator size="large" color="#2563EB" />
      </View>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <ThemeProvider>
          <ToastProvider>
            <AuthProvider>
              <StatusBar style="dark" />
              <MainApp />
            </AuthProvider>
          </ToastProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  thanksBox: {
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.sm,
  },
});
