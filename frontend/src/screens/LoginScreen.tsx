import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Building2, Palette, ShieldCheck, Sparkles, Users } from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { FONT_FAMILY, RADIUS, SHADOWS, SPACING, TYPOGRAPHY } from '../theme/tokens';

export function LoginScreen() {
  const { login, registerParent } = useAuth();
  const { theme } = useTheme();
  const { isMobile, isDesktop } = useResponsive();
  const [mode, setMode] = useState<'login' | 'register'>('login');

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // Parent registration fields
  const [schoolCode, setSchoolCode] = useState('DEMO01');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    setError(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        await login(identifier.trim(), password);
      } else {
        await registerParent({
          schoolCode: schoolCode.trim(),
          fullName: fullName.trim(),
          phone: phone.trim() || undefined,
          email: email.trim() || undefined,
          password,
        });
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to authenticate');
    } finally {
      setLoading(false);
    }
  }

  function fillDemo(demoEmail: string, demoPass: string) {
    setMode('login');
    setIdentifier(demoEmail);
    setPassword(demoPass);
    setError(null);
  }

  const renderFormContent = () => (
    <View style={[styles.formWrapper, !isMobile && styles.formWrapperDesktop]}>
      {isMobile ? (
        <View style={styles.brandHeader}>
          <View style={[styles.logoBadge, { backgroundColor: theme.primary }]}>
            <Text style={[styles.logoText, { color: theme.buttonText }]}>AS</Text>
          </View>
          <Text style={[TYPOGRAPHY.pageHeading, { color: theme.text }]}>Apna School</Text>
          <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted, marginTop: 4 }]}>
            One App for Schools, Staff & Parents
          </Text>
        </View>
      ) : (
        <View style={styles.desktopFormHeader}>
          <Text style={[TYPOGRAPHY.pageHeading, { color: theme.text }]}>
            {mode === 'login' ? 'Sign in to your workspace' : 'Parent Registration'}
          </Text>
          <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted, marginTop: 6 }]}>
            {mode === 'login'
              ? 'Access your school dashboard, staff portal, or parent account.'
              : 'Join your school using the school code provided by administration.'}
          </Text>
        </View>
      )}

      <View
        style={[
          styles.card,
          { backgroundColor: theme.surface, borderColor: theme.border },
          SHADOWS.card,
        ]}
      >
        <View style={[styles.tabRow, { backgroundColor: theme.background }]}>
          <Pressable
            style={[styles.tabButton, mode === 'login' && { backgroundColor: theme.surface }]}
            onPress={() => {
              setMode('login');
              setError(null);
            }}
          >
            <Text
              style={[
                styles.tabText,
                { color: mode === 'login' ? theme.primary : theme.textMuted },
              ]}
            >
              Sign In
            </Text>
          </Pressable>
          <Pressable
            style={[styles.tabButton, mode === 'register' && { backgroundColor: theme.surface }]}
            onPress={() => {
              setMode('register');
              setError(null);
            }}
          >
            <Text
              style={[
                styles.tabText,
                { color: mode === 'register' ? theme.primary : theme.textMuted },
              ]}
            >
              Parent Sign Up
            </Text>
          </Pressable>
        </View>

        {error ? (
          <View style={[styles.errorBox, { backgroundColor: theme.dangerLight }]}>
            <Text style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
          </View>
        ) : null}

        {mode === 'login' ? (
          <>
            <Text style={[styles.label, { color: theme.text }]}>Email or Phone</Text>
            <TextInput
              style={[
                styles.input,
                {
                  borderColor: theme.border,
                  color: theme.text,
                  backgroundColor: theme.surfaceMuted,
                },
              ]}
              placeholder="e.g. principal@demo.com"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="none"
              keyboardType="email-address"
              value={identifier}
              onChangeText={setIdentifier}
            />
          </>
        ) : (
          <>
            <Text style={[styles.label, { color: theme.text }]}>School Code</Text>
            <TextInput
              style={[
                styles.input,
                {
                  borderColor: theme.border,
                  color: theme.text,
                  backgroundColor: theme.surfaceMuted,
                },
              ]}
              placeholder="e.g. DEMO01"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="characters"
              value={schoolCode}
              onChangeText={setSchoolCode}
            />

            <Text style={[styles.label, { color: theme.text }]}>Parent Full Name</Text>
            <TextInput
              style={[
                styles.input,
                {
                  borderColor: theme.border,
                  color: theme.text,
                  backgroundColor: theme.surfaceMuted,
                },
              ]}
              placeholder="e.g. Priya Verma"
              placeholderTextColor={theme.textMuted}
              value={fullName}
              onChangeText={setFullName}
            />

            <Text style={[styles.label, { color: theme.text }]}>Phone Number</Text>
            <TextInput
              style={[
                styles.input,
                {
                  borderColor: theme.border,
                  color: theme.text,
                  backgroundColor: theme.surfaceMuted,
                },
              ]}
              placeholder="10-digit mobile number"
              placeholderTextColor={theme.textMuted}
              keyboardType="phone-pad"
              value={phone}
              onChangeText={setPhone}
            />

            <Text style={[styles.label, { color: theme.text }]}>Email (Optional)</Text>
            <TextInput
              style={[
                styles.input,
                {
                  borderColor: theme.border,
                  color: theme.text,
                  backgroundColor: theme.surfaceMuted,
                },
              ]}
              placeholder="parent@example.com"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="none"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
            />
          </>
        )}

        <Text style={[styles.label, { color: theme.text }]}>Password</Text>
        <TextInput
          style={[
            styles.input,
            {
              borderColor: theme.border,
              color: theme.text,
              backgroundColor: theme.surfaceMuted,
            },
          ]}
          placeholder="Enter password"
          placeholderTextColor={theme.textMuted}
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />

        <Pressable
          style={({ pressed }) => [
            styles.primaryBtn,
            { backgroundColor: theme.buttonBg },
            pressed && styles.pressed,
          ]}
          onPress={handleSubmit}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color={theme.buttonText} />
          ) : (
            <Text style={[styles.primaryBtnText, { color: theme.buttonText }]}>
              {mode === 'login' ? 'Sign In' : 'Create Parent Account'}
            </Text>
          )}
        </Pressable>
      </View>

      <View
        style={[
          styles.demoCard,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.demoTitle, { color: theme.textMuted }]}>
          Quick Demo Accounts (Seeded)
        </Text>
        <View style={styles.demoGrid}>
          <Pressable
            style={[styles.demoChip, { backgroundColor: theme.primaryLight }]}
            onPress={() => fillDemo('superadmin@apnaschool.com', 'Admin@123')}
          >
            <Text style={[styles.demoChipText, { color: theme.primaryDark }]}>Super Admin</Text>
          </Pressable>
          <Pressable
            style={[styles.demoChip, { backgroundColor: theme.primaryLight }]}
            onPress={() => fillDemo('principal@demo.com', 'School@123')}
          >
            <Text style={[styles.demoChipText, { color: theme.primaryDark }]}>
              School Super Admin
            </Text>
          </Pressable>
          <Pressable
            style={[styles.demoChip, { backgroundColor: theme.primaryLight }]}
            onPress={() => fillDemo('teacher@demo.com', 'Demo@123')}
          >
            <Text style={[styles.demoChipText, { color: theme.primaryDark }]}>Teacher</Text>
          </Pressable>
          <Pressable
            style={[styles.demoChip, { backgroundColor: theme.primaryLight }]}
            onPress={() => fillDemo('parent@demo.com', 'Demo@123')}
          >
            <Text style={[styles.demoChipText, { color: theme.primaryDark }]}>Parent</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {isMobile ? (
        <ScrollView
          contentContainerStyle={styles.mobileScroll}
          keyboardShouldPersistTaps="handled"
        >
          {renderFormContent()}
        </ScrollView>
      ) : (
        <View style={styles.desktopSplit}>
          {/* Left SaaS Hero Panel */}
          <View
            style={[
              styles.heroPanel,
              {
                backgroundColor: theme.navy,
                width: isDesktop ? '45%' : '40%',
              },
            ]}
          >
            <View style={styles.heroTop}>
              <View style={[styles.heroLogo, { backgroundColor: theme.primary }]}>
                <Text style={styles.heroLogoText}>AS</Text>
              </View>
              <Text style={styles.heroBrand}>Apna-School</Text>
            </View>

            <View style={styles.heroBody}>
              <View style={styles.heroPill}>
                <Sparkles size={14} color="#93C5FD" />
                <Text style={styles.heroPillText}>Multi-Tenant School SaaS</Text>
              </View>
              <Text style={styles.heroTitle}>
                One Unified Ecosystem for Modern Schools.
              </Text>
              <Text style={styles.heroSubtitle}>
                Manage academics, attendance, fees, HR, library, transport, and parent
                communication under your school&apos;s own white-label brand.
              </Text>

              <View style={styles.featureList}>
                <View style={styles.featureItem}>
                  <Building2 size={18} color="#60A5FA" />
                  <Text style={styles.featureText}>Complete Tenant Data Isolation</Text>
                </View>
                <View style={styles.featureItem}>
                  <ShieldCheck size={18} color="#34D399" />
                  <Text style={styles.featureText}>Dynamic Custom Roles & Permissions</Text>
                </View>
                <View style={styles.featureItem}>
                  <Palette size={18} color="#C084FC" />
                  <Text style={styles.featureText}>Custom School Brand Theme Engine</Text>
                </View>
                <View style={styles.featureItem}>
                  <Users size={18} color="#FBBF24" />
                  <Text style={styles.featureText}>Real-Time Parent & Teacher Portal</Text>
                </View>
              </View>
            </View>

            <Text style={styles.heroFooter}>
              Android • iOS • Web — Built for Enterprise Scale
            </Text>
          </View>

          {/* Right Form Panel */}
          <ScrollView
            style={styles.rightPanel}
            contentContainerStyle={styles.rightPanelContent}
            keyboardShouldPersistTaps="handled"
          >
            {renderFormContent()}
          </ScrollView>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  mobileScroll: {
    flexGrow: 1,
    padding: SPACING.md,
    justifyContent: 'center',
  },
  desktopSplit: {
    flex: 1,
    flexDirection: 'row',
  },
  heroPanel: {
    padding: 40,
    justifyContent: 'space-between',
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  heroLogo: {
    width: 42,
    height: 42,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroLogoText: {
    fontFamily: FONT_FAMILY.bold,
    color: '#FFFFFF',
    fontSize: 18,
  },
  heroBrand: {
    fontFamily: FONT_FAMILY.bold,
    color: '#FFFFFF',
    fontSize: 20,
  },
  heroBody: {
    gap: 16,
    maxWidth: 440,
  },
  heroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
  },
  heroPillText: {
    fontFamily: FONT_FAMILY.medium,
    color: '#DBEAFE',
    fontSize: 12,
  },
  heroTitle: {
    fontFamily: FONT_FAMILY.bold,
    color: '#FFFFFF',
    fontSize: 32,
    lineHeight: 40,
    letterSpacing: -0.5,
  },
  heroSubtitle: {
    fontFamily: FONT_FAMILY.regular,
    color: '#CBD5E1',
    fontSize: 15,
    lineHeight: 24,
  },
  featureList: {
    marginTop: 8,
    gap: 12,
  },
  featureItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  featureText: {
    fontFamily: FONT_FAMILY.medium,
    color: '#E2E8F0',
    fontSize: 14,
  },
  heroFooter: {
    fontFamily: FONT_FAMILY.regular,
    color: '#94A3B8',
    fontSize: 12,
  },
  rightPanel: {
    flex: 1,
  },
  rightPanelContent: {
    flexGrow: 1,
    padding: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formWrapper: {
    width: '100%',
  },
  formWrapperDesktop: {
    maxWidth: 440,
  },
  desktopFormHeader: {
    marginBottom: SPACING.lg,
  },
  brandHeader: {
    alignItems: 'center',
    marginBottom: SPACING.lg,
  },
  logoBadge: {
    width: 60,
    height: 60,
    borderRadius: RADIUS.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.sm,
  },
  logoText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: 24,
  },
  card: {
    borderRadius: RADIUS.lg,
    padding: SPACING.xl,
    borderWidth: 1,
  },
  tabRow: {
    flexDirection: 'row',
    borderRadius: RADIUS.md,
    padding: 4,
    marginBottom: SPACING.md,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
  },
  tabText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 14,
  },
  label: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: 13,
    marginBottom: 6,
    marginTop: 12,
  },
  input: {
    height: 48,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: 14,
    fontFamily: FONT_FAMILY.regular,
    fontSize: 15,
  },
  primaryBtn: {
    height: 48,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: SPACING.lg,
  },
  primaryBtnText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 15,
  },
  pressed: {
    opacity: 0.86,
  },
  errorBox: {
    padding: SPACING.sm,
    borderRadius: RADIUS.sm,
    marginBottom: SPACING.xs,
  },
  errorText: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: 13,
  },
  demoCard: {
    marginTop: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  demoTitle: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 12,
    textTransform: 'uppercase',
    marginBottom: SPACING.sm,
  },
  demoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  demoChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
  },
  demoChipText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 12,
  },
});
