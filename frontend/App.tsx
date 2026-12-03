import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { AppShell, AppTab } from './src/components/layout/AppShell';
import { ToastProvider } from './src/components/ui';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { RolesScreen } from './src/screens/RolesScreen';
import { SchoolsScreen } from './src/screens/SchoolsScreen';
import { ThemeSettingsScreen } from './src/screens/ThemeSettingsScreen';
import { UsersScreen } from './src/screens/UsersScreen';
import { TYPOGRAPHY } from './src/theme/tokens';

function MainApp() {
  const { user, isLoading, hasPermission } = useAuth();
  const { theme } = useTheme();
  const [activeTab, setActiveTab] = useState<AppTab>('home');

  if (isLoading) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.primary} />
        <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted }]}>
          Loading workspace...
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
    <AppShell activeTab={currentTab} onSelectTab={setActiveTab}>
      {currentTab === 'home' && <DashboardScreen onNavigate={setActiveTab} />}
      {currentTab === 'schools' && <SchoolsScreen />}
      {currentTab === 'roles' && <RolesScreen />}
      {currentTab === 'users' && <UsersScreen />}
      {currentTab === 'theme' && <ThemeSettingsScreen />}
    </AppShell>
  );
}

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
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  authWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  authInner: { flex: 1, width: '100%', maxWidth: 460 },
});
