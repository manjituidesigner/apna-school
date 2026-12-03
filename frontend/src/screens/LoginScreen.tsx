import React, { useEffect, useState } from 'react';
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
import {
  BriefcaseBusiness,
  Building2,
  GraduationCap,
  KeyRound,
  Palette,
  Phone,
  School,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { FONT_FAMILY, RADIUS, SHADOWS, SPACING, TYPOGRAPHY } from '../theme/tokens';
import { UserType } from '../types/auth';

const USER_TYPE_OPTIONS: {
  value: UserType;
  label: string;
  renderIcon: (color: string) => React.ReactNode;
}[] = [
  {
    value: 'SUPER_ADMIN',
    label: 'Platform Super Admin',
    renderIcon: (color) => <ShieldCheck size={15} color={color} strokeWidth={1.9} />,
  },
  {
    value: 'SCHOOL_SUPER_ADMIN',
    label: 'School Super Admin',
    renderIcon: (color) => <School size={15} color={color} strokeWidth={1.9} />,
  },
  {
    value: 'STAFF',
    label: 'School Staff',
    renderIcon: (color) => <BriefcaseBusiness size={15} color={color} strokeWidth={1.9} />,
  },
  {
    value: 'PARENT',
    label: 'Parent',
    renderIcon: (color) => <Users size={15} color={color} strokeWidth={1.9} />,
  },
  {
    value: 'STUDENT',
    label: 'Student',
    renderIcon: (color) => <GraduationCap size={15} color={color} strokeWidth={1.9} />,
  },
];

export function LoginScreen() {
  const { sendOtp, verifyOtp, login } = useAuth();
  const { theme } = useTheme();
  const { isMobile, isDesktop } = useResponsive();

  const [authMode, setAuthMode] = useState<'otp' | 'register' | 'password'>('otp');
  const [otpStep, setOtpStep] = useState<'phone' | 'verify'>('phone');

  // Mobile + OTP fields
  const [phone, setPhone] = useState('');
  const [userType, setUserType] = useState<UserType>('PARENT');
  const [schoolCode, setSchoolCode] = useState('DEMO01');
  const [otp, setOtp] = useState('');
  const [challengeId, setChallengeId] = useState<string | undefined>(undefined);
  const [fullName, setFullName] = useState('');
  const [isNewUser, setIsNewUser] = useState(false);
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  // Password login fields
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  async function handleSendOtp() {
    setError(null);
    const cleaned = phone.trim().replace(/\s+/g, '');
    if (!/^[6-9]\d{9}$/.test(cleaned) && cleaned.length < 10) {
      setError('Please enter a valid 10-digit Indian mobile number');
      return;
    }
    if (authMode === 'register' && fullName.trim().length < 2) {
      setError('Please enter your full name');
      return;
    }
    setLoading(true);
    try {
      const res = await sendOtp(cleaned, userType);
      setChallengeId(res.challengeId);
      setIsNewUser(authMode === 'register' ? true : res.isNewUser);
      setDevOtp(res.devOtp || null);
      setCooldown(res.resendCooldownSeconds ?? 30);
      setOtpStep('verify');
    } catch (err: any) {
      setError(err?.message || 'Could not send OTP');
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp() {
    setError(null);
    if (otp.trim().length !== 6) {
      setError('Please enter the 6-digit OTP shown on screen');
      return;
    }
    if (isNewUser && fullName.trim().length < 2) {
      setError('Please enter your full name to create your account');
      return;
    }
    setLoading(true);
    try {
      await verifyOtp({
        challengeId,
        phone: phone.trim().replace(/\s+/g, ''),
        otp: otp.trim(),
        fullName: isNewUser ? fullName.trim() : undefined,
        userType,
        schoolCode: userType !== 'SUPER_ADMIN' ? schoolCode.trim() : undefined,
      });
    } catch (err: any) {
      setError(err?.message || 'OTP verification failed');
    } finally {
      setLoading(false);
    }
  }

  async function handlePasswordLogin() {
    setError(null);
    setLoading(true);
    try {
      await login(identifier.trim(), password);
    } catch (err: any) {
      setError(err?.message || 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  }

  function fillDemo(demoEmail: string, demoPass: string) {
    setAuthMode('password');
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
          <Text style={[TYPOGRAPHY.pageHeading, { color: theme.text, textAlign: 'center' }]}>
            Welcome to Apna-School
          </Text>
          <Text
            style={[
              TYPOGRAPHY.subheading,
              { color: theme.textMuted, marginTop: 4, textAlign: 'center' },
            ]}
          >
            Your complete school management platform
          </Text>
        </View>
      ) : (
        <View style={styles.desktopFormHeader}>
          <Text style={[TYPOGRAPHY.pageHeading, { color: theme.text }]}>
            {authMode === 'register'
              ? 'Create Your Account'
              : otpStep === 'verify'
              ? 'Verify OTP'
              : 'Welcome to Apna-School'}
          </Text>
          <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted, marginTop: 6 }]}>
            Your complete school management platform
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
            style={[styles.tabButton, authMode === 'otp' && { backgroundColor: theme.surface }]}
            onPress={() => {
              setAuthMode('otp');
              setOtpStep('phone');
              setError(null);
            }}
          >
            <Text
              style={[
                styles.tabText,
                { color: authMode === 'otp' ? theme.primary : theme.textMuted },
              ]}
            >
              Sign In (OTP)
            </Text>
          </Pressable>
          <Pressable
            style={[styles.tabButton, authMode === 'register' && { backgroundColor: theme.surface }]}
            onPress={() => {
              setAuthMode('register');
              setOtpStep('phone');
              setError(null);
            }}
          >
            <Text
              style={[
                styles.tabText,
                { color: authMode === 'register' ? theme.primary : theme.textMuted },
              ]}
            >
              Register
            </Text>
          </Pressable>
          <Pressable
            style={[styles.tabButton, authMode === 'password' && { backgroundColor: theme.surface }]}
            onPress={() => {
              setAuthMode('password');
              setError(null);
            }}
          >
            <Text
              style={[
                styles.tabText,
                { color: authMode === 'password' ? theme.primary : theme.textMuted },
              ]}
            >
              Password
            </Text>
          </Pressable>
        </View>

        {error ? (
          <View style={[styles.errorBox, { backgroundColor: theme.dangerLight }]}>
            <Text style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
          </View>
        ) : null}

        {authMode === 'otp' || authMode === 'register' ? (
          otpStep === 'phone' ? (
            <>
              {authMode === 'register' ? (
                <>
                  <Text style={[styles.label, { color: theme.text }]}>Full Name</Text>
                  <TextInput
                    style={[
                      styles.input,
                      {
                        borderColor: theme.border,
                        color: theme.text,
                        backgroundColor: theme.surfaceMuted,
                      },
                    ]}
                    placeholder="e.g. Manjit Singh"
                    placeholderTextColor={theme.textMuted}
                    value={fullName}
                    onChangeText={setFullName}
                  />
                </>
              ) : null}

              <Text style={[styles.label, { color: theme.text }]}>Mobile Number</Text>
              <View
                style={[
                  styles.inputBox,
                  {
                    borderColor: theme.border,
                    backgroundColor: theme.surfaceMuted,
                  },
                ]}
              >
                <View style={[styles.countryBadge, { borderRightColor: theme.border }]}>
                  <Text style={[styles.countryText, { color: theme.text }]}>+91</Text>
                </View>
                <Phone size={16} color={theme.textMuted} />
                <TextInput
                  style={[styles.inputInner, { color: theme.text }]}
                  placeholder="10-digit mobile number"
                  placeholderTextColor={theme.textMuted}
                  keyboardType="number-pad"
                  maxLength={10}
                  value={phone}
                  onChangeText={setPhone}
                />
              </View>

              <Text style={[styles.label, { color: theme.text }]}>Select User Type</Text>
              <View style={styles.chipWrap}>
                {USER_TYPE_OPTIONS.map((opt) => {
                  const active = userType === opt.value;
                  const iconColor = active ? theme.primaryDark : theme.textMuted;
                  return (
                    <Pressable
                      key={opt.value}
                      style={[
                        styles.typeChip,
                        {
                          borderColor: active ? theme.primary : theme.border,
                          backgroundColor: active ? theme.primaryLight : theme.surfaceMuted,
                        },
                      ]}
                      onPress={() => setUserType(opt.value)}
                    >
                      {opt.renderIcon(iconColor)}
                      <Text style={[styles.typeChipText, { color: iconColor }]}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {userType !== 'SUPER_ADMIN' ? (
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
                </>
              ) : null}

              <Pressable
                style={({ pressed }) => [
                  styles.primaryBtn,
                  { backgroundColor: theme.buttonBg },
                  pressed && styles.pressed,
                ]}
                onPress={handleSendOtp}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color={theme.buttonText} />
                ) : (
                  <Text style={[styles.primaryBtnText, { color: theme.buttonText }]}>
                    {authMode === 'register' ? 'Register & Get OTP' : 'Continue'}
                  </Text>
                )}
              </Pressable>

              <Pressable
                style={styles.backLink}
                onPress={() => {
                  setAuthMode(authMode === 'register' ? 'otp' : 'register');
                  setOtpStep('phone');
                  setError(null);
                }}
              >
                <Text style={[styles.backLinkText, { color: theme.primary }]}>
                  {authMode === 'register'
                    ? 'Already have an account? Sign In →'
                    : "Don't have an account? Register here →"}
                </Text>
              </Pressable>
            </>
          ) : (
            <>
              {devOtp ? (
                <View
                  style={[
                    styles.otpBanner,
                    { backgroundColor: theme.primaryLight, borderColor: theme.primary },
                  ]}
                >
                  <KeyRound size={18} color={theme.primaryDark} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.otpBannerTitle, { color: theme.primaryDark }]}>
                      Testing OTP: {devOtp}
                    </Text>
                    <Text style={[styles.otpBannerSub, { color: theme.primaryDark }]}>
                      {isNewUser
                        ? 'New mobile number — enter OTP & your name to register.'
                        : 'Existing account found — enter OTP to sign in.'}
                    </Text>
                  </View>
                </View>
              ) : null}

              <Text style={[styles.label, { color: theme.text }]}>Enter 6-Digit OTP</Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    borderColor: theme.border,
                    color: theme.text,
                    backgroundColor: theme.surfaceMuted,
                    letterSpacing: 6,
                    fontFamily: FONT_FAMILY.bold,
                  },
                ]}
                placeholder="000000"
                placeholderTextColor={theme.textMuted}
                keyboardType="number-pad"
                maxLength={6}
                value={otp}
                onChangeText={setOtp}
              />

              {isNewUser ? (
                <>
                  <Text style={[styles.label, { color: theme.text }]}>Your Full Name</Text>
                  <TextInput
                    style={[
                      styles.input,
                      {
                        borderColor: theme.border,
                        color: theme.text,
                        backgroundColor: theme.surfaceMuted,
                      },
                    ]}
                    placeholder="e.g. Manjit Singh"
                    placeholderTextColor={theme.textMuted}
                    value={fullName}
                    onChangeText={setFullName}
                  />
                </>
              ) : null}

              <Pressable
                style={({ pressed }) => [
                  styles.primaryBtn,
                  { backgroundColor: theme.buttonBg },
                  pressed && styles.pressed,
                ]}
                onPress={handleVerifyOtp}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color={theme.buttonText} />
                ) : (
                  <Text style={[styles.primaryBtnText, { color: theme.buttonText }]}>
                    {isNewUser ? 'Verify & Create Account' : 'Verify & Sign In'}
                  </Text>
                )}
              </Pressable>

              <View style={styles.otpActionRow}>
                <Pressable
                  onPress={() => {
                    setOtpStep('phone');
                    setOtp('');
                    setError(null);
                  }}
                >
                  <Text style={[styles.backLinkText, { color: theme.textMuted }]}>
                    ← Change Number
                  </Text>
                </Pressable>

                <Pressable onPress={handleSendOtp} disabled={cooldown > 0 || loading}>
                  <Text
                    style={[
                      styles.backLinkText,
                      { color: cooldown > 0 ? theme.textMuted : theme.primary },
                    ]}
                  >
                    {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend OTP'}
                  </Text>
                </Pressable>
              </View>
            </>
          )
        ) : (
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
              onPress={handlePasswordLogin}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color={theme.buttonText} />
              ) : (
                <Text style={[styles.primaryBtnText, { color: theme.buttonText }]}>Sign In</Text>
              )}
            </Pressable>
          </>
        )}
      </View>

      <View
        style={[
          styles.demoCard,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.demoTitle, { color: theme.textMuted }]}>
          Quick Demo Accounts (Password Login)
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
              School Admin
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
          <Pressable
            style={[styles.demoChip, { backgroundColor: theme.primaryLight }]}
            onPress={() => fillDemo('student@demo.com', 'Demo@123')}
          >
            <Text style={[styles.demoChipText, { color: theme.primaryDark }]}>Student</Text>
          </Pressable>
        </View>
      </View>

      <Text style={[styles.footerText, { color: theme.textMuted }]}>
        Terms &amp; Conditions • Privacy Policy • v1.0.0
      </Text>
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
                  <Text style={styles.featureText}>Dynamic Custom Roles &amp; Permissions</Text>
                </View>
                <View style={styles.featureItem}>
                  <Palette size={18} color="#C084FC" />
                  <Text style={styles.featureText}>Custom School Brand Theme Engine</Text>
                </View>
                <View style={styles.featureItem}>
                  <Users size={18} color="#FBBF24" />
                  <Text style={styles.featureText}>Real-Time Parent &amp; Teacher Portal</Text>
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
    maxWidth: 460,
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
    fontSize: 13,
  },
  label: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: 13,
    marginBottom: 6,
    marginTop: 12,
  },
  inputBox: {
    height: 48,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  countryBadge: {
    paddingRight: 10,
    borderRightWidth: 1,
    height: 28,
    justifyContent: 'center',
  },
  countryText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 14,
  },
  inputInner: {
    flex: 1,
    height: '100%',
    fontFamily: FONT_FAMILY.regular,
    fontSize: 15,
  },
  input: {
    height: 48,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: 14,
    fontFamily: FONT_FAMILY.regular,
    fontSize: 15,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  typeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  typeChipText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 12,
  },
  otpBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    marginBottom: SPACING.xs,
  },
  otpBannerTitle: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: 16,
  },
  otpBannerSub: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: 12,
    marginTop: 2,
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
  backLink: {
    alignItems: 'center',
    marginTop: SPACING.md,
    paddingVertical: 4,
  },
  otpActionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.md,
  },
  backLinkText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 13,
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
  footerText: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: 12,
    textAlign: 'center',
    marginTop: SPACING.md,
  },
});
