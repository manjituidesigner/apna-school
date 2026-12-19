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
import { AppShell, AppTab } from './src/components/layout/AppShell';
import { Button, Card, EmptyState, ModalDialog, ToastProvider } from './src/components/ui';
import { CheckCircle2, Sparkles } from 'lucide-react-native';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { AcademicSessionsScreen } from './src/screens/AcademicSessionsScreen';
import { AdmissionsScreen } from './src/screens/AdmissionsScreen';
import { AttendanceScreen } from './src/screens/AttendanceScreen';
import { CalendarScreen } from './src/screens/CalendarScreen';
import { ClassesSectionsScreen } from './src/screens/ClassesSectionsScreen';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { DepartmentsScreen } from './src/screens/DepartmentsScreen';
import { DesignationsScreen } from './src/screens/DesignationsScreen';
import { EmployeesScreen } from './src/screens/EmployeesScreen';
import { ExaminationsScreen } from './src/screens/ExaminationsScreen';
import { FeesScreen } from './src/screens/FeesScreen';
import { LibraryScreen } from './src/screens/LibraryScreen';
import { TransportScreen } from './src/screens/TransportScreen';
import { CanteenScreen } from './src/screens/CanteenScreen';
import { ComplaintsScreen } from './src/screens/ComplaintsScreen';
import { NotificationsScreen } from './src/screens/NotificationsScreen';
import { HrPayrollScreen } from './src/screens/HrPayrollScreen';
import { EmployeeWorkspaceScreen } from './src/screens/EmployeeWorkspaceScreen';
import { GuardiansScreen } from './src/screens/GuardiansScreen';
import { HomeworkScreen } from './src/screens/HomeworkScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { RolesScreen } from './src/screens/RolesScreen';
import { SchoolProfileScreen } from './src/screens/SchoolProfileScreen';
import { SchoolSettingsScreen } from './src/screens/SchoolSettingsScreen';
import { SchoolsScreen } from './src/screens/SchoolsScreen';
import { StudentsScreen } from './src/screens/StudentsScreen';
import { SubjectsScreen } from './src/screens/SubjectsScreen';
import { TimetableScreen } from './src/screens/TimetableScreen';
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

  const implementedTabs: AppTab[] = [
    'home',
    'workspace',
    'schools',
    'sessions',
    'classes',
    'subjects',
    'departments',
    'employees',
    'designations',
    'calendar',
    'roles',
    'users',
    'theme',
    'setup',
    'admissions',
    'students',
    'parents',
    'timetable',
    'attendance',
    'homework',
    'exams',
    'fees',
    'library',
    'transport',
    'canteen',
    'complaints',
    'notifications',
    'hr',
    'leaves',
  ];
  const isComingSoon = !implementedTabs.includes(activeTab);

  return (
    <>
      <AppShell activeTab={activeTab} onSelectTab={setActiveTab}>
        {activeTab === 'home' && <DashboardScreen onNavigate={setActiveTab} />}
        {activeTab === 'workspace' && <EmployeeWorkspaceScreen />}
        {activeTab === 'schools' && <SchoolsScreen />}
        {activeTab === 'sessions' && <AcademicSessionsScreen />}
        {activeTab === 'classes' && <ClassesSectionsScreen />}
        {activeTab === 'subjects' && <SubjectsScreen />}
        {activeTab === 'departments' && <DepartmentsScreen />}
        {activeTab === 'employees' && <EmployeesScreen />}
        {activeTab === 'designations' && <DesignationsScreen />}
        {activeTab === 'calendar' && <CalendarScreen />}
        {activeTab === 'roles' && <RolesScreen />}
        {activeTab === 'users' && <UsersScreen />}
        {activeTab === 'theme' && <SchoolProfileScreen />}
        {activeTab === 'setup' && <SchoolSettingsScreen onNavigate={setActiveTab} />}
        {activeTab === 'admissions' && <AdmissionsScreen />}
        {activeTab === 'students' && <StudentsScreen />}
        {activeTab === 'parents' && <GuardiansScreen />}
        {activeTab === 'timetable' && <TimetableScreen />}
        {activeTab === 'attendance' && <AttendanceScreen />}
        {activeTab === 'homework' && <HomeworkScreen />}
        {activeTab === 'exams' && <ExaminationsScreen />}
        {activeTab === 'fees' && <FeesScreen />}
        {activeTab === 'library' && <LibraryScreen />}
        {activeTab === 'transport' && <TransportScreen />}
        {activeTab === 'canteen' && <CanteenScreen />}
        {activeTab === 'complaints' && <ComplaintsScreen />}
        {activeTab === 'notifications' && <NotificationsScreen />}
        {activeTab === 'hr' && <HrPayrollScreen initialTab="overview" />}
        {activeTab === 'leaves' && <HrPayrollScreen initialTab="leave" />}
        {isComingSoon ? (
          <Card>
            <EmptyState
              icon={<Sparkles size={26} color={theme.primary} />}
              title={`${activeTab.charAt(0).toUpperCase() + activeTab.slice(1)} Module`}
              description="This module will be built in the upcoming screen-by-screen phase."
              actionLabel="Back to Dashboard"
              onAction={() => setActiveTab('home')}
            />
          </Card>
        ) : null}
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
