import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Database,
  Globe,
  History,
  LayoutDashboard,
  RotateCcw,
  Save,
  Settings,
  ShieldCheck,
  Sliders,
  UserCog,
  Workflow,
  AlertCircle,
} from 'lucide-react-native';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  ModalDialog,
  Skeleton,
  useToast,
} from '../components/ui';
import type { AppTab } from '../components/layout/AppShell';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { apiRequest } from '../services/api';
import { FONT_FAMILY, RADIUS, SPACING, TYPOGRAPHY } from '../theme/tokens';
import {
  formatSchoolCurrency,
  formatSchoolDate,
  formatSchoolNumber,
  getUserLanguagePreference,
  setUserLanguagePreference,
  translateKey,
} from '../utils/localization';

type SettingsSection =
  | 'overview'
  | 'general'
  | 'localization'
  | 'academic'
  | 'attendance'
  | 'notifications'
  | 'security'
  | 'users'
  | 'privacy'
  | 'workflows'
  | 'system'
  | 'history';

interface SettingsResponse {
  overview: {
    completionPercentage: number;
    completedCount: number;
    totalCount: number;
    statuses: Array<{
      key: string;
      label: string;
      completed: boolean;
      targetTab?: AppTab;
      targetSection?: SettingsSection;
    }>;
    lastUpdated: { section: string; changed_by_name: string; created_at: string } | null;
  };
  general: Record<string, any>;
  localization: Record<string, any>;
  academic: Record<string, any>;
  attendance: Record<string, any>;
  notifications: Record<string, any>;
  security: Record<string, any>;
  privacy: Record<string, any>;
  workflows: Record<string, any>;
  system: Record<string, any>;
  sessions: Array<{ id: string; name: string; is_active: boolean }>;
  platformSecurityBounds: Record<string, { min: number; max: number }>;
}

const NAV_ITEMS: Array<{
  key: SettingsSection;
  label: string;
  desc: string;
  icon: (color: string) => React.ReactNode;
}> = [
  { key: 'overview', label: 'Overview', desc: 'Setup completion & status', icon: (c) => <LayoutDashboard size={17} color={c} /> },
  { key: 'general', label: 'General', desc: 'Identity, currency & formats', icon: (c) => <Settings size={17} color={c} /> },
  { key: 'localization', label: 'Localization', desc: 'Languages & regional rules', icon: (c) => <Globe size={17} color={c} /> },
  { key: 'academic', label: 'Academic', desc: 'Grading, ranking & visibility', icon: (c) => <BookOpen size={17} color={c} /> },
  { key: 'attendance', label: 'Attendance', desc: 'Cut-off, late & locking rules', icon: (c) => <CalendarCheck size={17} color={c} /> },
  { key: 'notifications', label: 'Notifications', desc: 'Channels & quiet hours', icon: (c) => <Bell size={17} color={c} /> },
  { key: 'security', label: 'Security', desc: 'Session, OTP & lockouts', icon: (c) => <ShieldCheck size={17} color={c} /> },
  { key: 'users', label: 'Users & Roles', desc: 'Defaults & approval policies', icon: (c) => <UserCog size={17} color={c} /> },
  { key: 'privacy', label: 'Data & Privacy', desc: 'Retention & data exports', icon: (c) => <Database size={17} color={c} /> },
  { key: 'workflows', label: 'Workflows', desc: 'Admission, leave & fee rules', icon: (c) => <Workflow size={17} color={c} /> },
  { key: 'system', label: 'System', desc: 'UI, tables & auto-refresh', icon: (c) => <Sliders size={17} color={c} /> },
  { key: 'history', label: 'Audit History', desc: 'Who changed what & when', icon: (c) => <History size={17} color={c} /> },
];

function OptionChips({
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  label: string;
  options: Array<{ value: string; label: string }>;
  value: string;
  onChange: (val: string) => void;
  disabled?: boolean;
}) {
  const { theme } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>{label}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {options.map((opt) => {
          const active = value === opt.value;
          return (
            <Pressable
              key={opt.value}
              disabled={disabled}
              onPress={() => onChange(opt.value)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? theme.primary : theme.surfaceMuted,
                  borderColor: active ? theme.primary : theme.border,
                  opacity: disabled ? 0.6 : 1,
                },
              ]}
            >
              <Text
                style={{
                  fontSize: 12,
                  fontFamily: FONT_FAMILY.medium,
                  color: active ? '#FFFFFF' : theme.text,
                }}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function ToggleRow({
  label,
  subtitle,
  value,
  onValueChange,
  disabled,
}: {
  label: string;
  subtitle?: string;
  value: boolean;
  onValueChange: (val: boolean) => void;
  disabled?: boolean;
}) {
  const { theme } = useTheme();
  return (
    <View style={[styles.toggleRow, { borderColor: theme.border }]}>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={{ fontSize: 14, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
          {label}
        </Text>
        {subtitle ? (
          <Text style={{ fontSize: 12, color: theme.textMuted, marginTop: 2 }}>{subtitle}</Text>
        ) : null}
      </View>
      <Switch
        value={Boolean(value)}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={{ false: theme.border, true: theme.primary }}
      />
    </View>
  );
}

export function SchoolSettingsScreen({ onNavigate }: { onNavigate?: (tab: AppTab) => void }) {
  const { theme } = useTheme();
  const { isDesktop, isMobile } = useResponsive();
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const canManage = user?.userType === 'SCHOOL_SUPER_ADMIN' || user?.userType === 'SUPER_ADMIN';

  const [section, setSection] = useState<SettingsSection>('overview');
  const [draft, setDraft] = useState<Record<string, any>>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [userLangPref, setUserLangPref] = useState<string | null>(null);

  useEffect(() => {
    getUserLanguagePreference().then(setUserLangPref);
  }, []);

  const settingsQuery = useQuery({
    queryKey: ['school-settings-all'],
    queryFn: () => apiRequest<SettingsResponse>('/school/settings'),
  });

  const historyQuery = useQuery({
    queryKey: ['school-settings-history'],
    enabled: section === 'history',
    queryFn: () =>
      apiRequest<{
        history: Array<{
          id: string;
          section: string;
          action: string;
          changes: Record<string, any>;
          changed_by_name: string | null;
          created_at: string;
        }>;
      }>('/school/settings/audit-history'),
  });

  const loadSectionDraft = (sec: SettingsSection, data: SettingsResponse | undefined) => {
    if (!data) return;
    setDirty(false);
    switch (sec) {
      case 'general':
        setDraft({
          displayName: data.general?.display_name || '',
          officialName: data.general?.official_name || '',
          defaultLanguage: data.general?.default_language || 'English',
          secondaryLanguage: data.general?.secondary_language || '',
          defaultCurrency: data.general?.default_currency || 'INR',
          country: data.general?.country || 'India',
          timezone: data.general?.timezone || 'Asia/Kolkata',
          dateFormat: data.general?.date_format || 'DD/MM/YYYY',
          timeFormat: data.general?.time_format || '12-hour',
          numberFormat: data.general?.number_format || 'en-IN',
          firstDayOfWeek: data.general?.first_day_of_week || 'Monday',
          defaultAcademicSessionId: data.general?.default_academic_session_id || '',
        });
        break;
      case 'localization':
        setDraft({
          supportedLanguages: data.localization?.supported_languages || ['English', 'Hindi', 'Punjabi'],
          allowUserLanguageOverride: data.localization?.allow_user_language_override ?? true,
          dateLocalization: data.localization?.date_localization ?? true,
          numberLocalization: data.localization?.number_localization ?? true,
          currencyFormatting: data.localization?.currency_formatting ?? true,
          timezoneAwareDisplay: data.localization?.timezone_aware_display ?? true,
        });
        break;
      case 'academic':
        setDraft({
          defaultPromotionBehavior: data.academic?.default_promotion_behavior || 'MANUAL_REVIEW',
          attendanceWorkingDayRules: data.academic?.attendance_working_day_rules || 'CALENDAR_BASED',
          examGradingPreference: data.academic?.exam_grading_preference || 'PERCENTAGE_AND_GRADE',
          resultPublicationPreference: data.academic?.result_publication_preference || 'ADMIN_APPROVAL',
          studentRankingVisibility: data.academic?.student_ranking_visibility || 'DISABLED',
          parentResultAccess: data.academic?.parent_result_access ?? true,
          homeworkVisibility: data.academic?.homework_visibility || 'STUDENTS_AND_PARENTS',
          classworkVisibility: data.academic?.classwork_visibility || 'STUDENTS_AND_PARENTS',
          syllabusProgressVisibility: data.academic?.syllabus_progress_visibility || 'STUDENTS_AND_PARENTS',
        });
        break;
      case 'attendance':
        setDraft({
          markingMethod: data.attendance?.marking_method || 'DAILY',
          defaultStatus: data.attendance?.default_status || 'UNMARKED',
          cutoffTime: data.attendance?.cutoff_time || '10:30',
          lateArrivalThresholdMins: String(data.attendance?.late_arrival_threshold_mins ?? 15),
          halfDayRules: data.attendance?.half_day_rules || 'BEFORE_12_30',
          correctionPermission: data.attendance?.correction_permission || 'CLASS_TEACHER_SAME_DAY',
          lockingPolicy: data.attendance?.locking_policy || 'LOCK_AFTER_48_HOURS',
          parentAbsenceNotification: data.attendance?.parent_absence_notification ?? true,
          reminderSchedule: data.attendance?.reminder_schedule || '10:00',
        });
        break;
      case 'notifications':
        setDraft({
          channelInApp: data.notifications?.channel_in_app ?? true,
          channelPush: data.notifications?.channel_push ?? true,
          channelEmail: data.notifications?.channel_email ?? true,
          channelSms: data.notifications?.channel_sms ?? false,
          parentNotifications: data.notifications?.parent_notifications ?? true,
          studentNotifications: data.notifications?.student_notifications ?? true,
          teacherNotifications: data.notifications?.teacher_notifications ?? true,
          staffNotifications: data.notifications?.staff_notifications ?? true,
          attendanceAlerts: data.notifications?.attendance_alerts ?? true,
          homeworkAlerts: data.notifications?.homework_alerts ?? true,
          feeReminders: data.notifications?.fee_reminders ?? true,
          leaveApprovalUpdates: data.notifications?.leave_approval_updates ?? true,
          holidayAnnouncements: data.notifications?.holiday_announcements ?? true,
          examNotifications: data.notifications?.exam_notifications ?? true,
          eventNotifications: data.notifications?.event_notifications ?? true,
          quietHoursStart: data.notifications?.quiet_hours_start || '21:00',
          quietHoursEnd: data.notifications?.quiet_hours_end || '07:00',
          deliveryPreference: data.notifications?.delivery_preference || 'IMMEDIATE',
        });
        break;
      case 'security':
        setDraft({
          sessionTimeoutMins: String(data.security?.session_timeout_mins ?? 60),
          maxLoginAttempts: String(data.security?.max_login_attempts ?? 5),
          otpExpiryMins: String(data.security?.otp_expiry_mins ?? 5),
          otpResendCooldownSecs: String(data.security?.otp_resend_cooldown_secs ?? 45),
          accountLockoutMins: String(data.security?.account_lockout_mins ?? 15),
          allowedAuthMethods: data.security?.allowed_auth_methods || ['MOBILE_OTP'],
          activeSessionVisibility: data.security?.active_session_visibility ?? true,
          deviceSessionManagement: data.security?.device_session_management ?? true,
          loginHistoryEnabled: data.security?.login_history_enabled ?? true,
          suspiciousLoginAlerts: data.security?.suspicious_login_alerts ?? true,
        });
        break;
      case 'users':
        setDraft({
          defaultNewEmployeeRole: data.security?.default_new_employee_role || 'SCHOOL_STAFF',
          defaultParentAccess: data.security?.default_parent_access ?? true,
          studentAccountAvailability: data.security?.student_account_availability ?? true,
          employeeInvitationPolicy: data.security?.employee_invitation_policy || 'ADMIN_INVITE_ONLY',
          parentStudentLinkingApproval: data.security?.parent_student_linking_approval ?? true,
          roleAssignmentApproval: data.security?.role_assignment_approval ?? true,
          accountActivationPolicy: data.security?.account_activation_policy || 'VERIFIED_ADMIN_APPROVAL',
        });
        break;
      case 'privacy':
        setDraft({
          documentRetentionDays: String(data.privacy?.document_retention_days ?? 1825),
          auditLogRetentionDays: String(data.privacy?.audit_log_retention_days ?? 365),
          dataExportPermission: data.privacy?.data_export_permission || 'SCHOOL_SUPER_ADMIN_ONLY',
          requireExportApproval: data.privacy?.require_export_approval ?? true,
          allowStudentExport: data.privacy?.allow_student_export ?? true,
          allowEmployeeExport: data.privacy?.allow_employee_export ?? true,
          privacyNoticeEnabled: data.privacy?.privacy_notice_enabled ?? true,
        });
        break;
      case 'workflows':
        setDraft({
          admissionApprovalRequired: data.workflows?.admission_approval_required ?? true,
          parentVerificationRequired: data.workflows?.parent_verification_required ?? true,
          studentIdPattern: data.workflows?.student_id_pattern || 'SCH-{YYYY}-{SEQ}',
          leaveApprovalWorkflow: data.workflows?.leave_approval_workflow || 'SINGLE_LEVEL',
          leaveDefaultApprover: data.workflows?.leave_default_approver || 'PRINCIPAL',
          leaveMultiLevelApproval: data.workflows?.leave_multi_level_approval ?? false,
          emergencyLeaveRules: data.workflows?.emergency_leave_rules || 'NOTIFY_IMMEDIATELY',
          lateFeeRules: data.workflows?.late_fee_rules || 'GRACE_5_DAYS',
          feeReminderPreference: data.workflows?.fee_reminder_preference || '3_DAYS_BEFORE_DUE',
          receiptNumberFormat: data.workflows?.receipt_number_format || 'RCPT-{YYYY}-{SEQ}',
          studentDocumentVerification: data.workflows?.student_document_verification ?? true,
          employeeDocumentVerification: data.workflows?.employee_document_verification ?? true,
        });
        break;
      case 'system':
        setDraft({
          defaultDashboardView: data.system?.default_dashboard_view || 'OVERVIEW',
          sidebarBehaviour: data.system?.sidebar_behaviour || 'EXPANDED',
          defaultTablePageSize: String(data.system?.default_table_page_size ?? 25),
          defaultSearchBehaviour: data.system?.default_search_behaviour || 'INSTANT',
          autoRefreshSeconds: String(data.system?.auto_refresh_seconds ?? 0),
          schoolBrandingDisplay: data.system?.school_branding_display ?? true,
          maintenanceNotificationEnabled: data.system?.maintenance_notification_enabled ?? true,
        });
        break;
      default:
        setDraft({});
    }
  };

  useEffect(() => {
    if (settingsQuery.data) {
      loadSectionDraft(section, settingsQuery.data);
    }
  }, [section, settingsQuery.data]);

  const updateField = (key: string, val: any) => {
    setDraft((prev) => ({ ...prev, [key]: val }));
    setDirty(true);
  };

  const handleSave = async () => {
    if (!canManage) return;
    setSaving(true);
    try {
      let payload: Record<string, any> = { ...draft };
      if (section === 'general' && !payload.defaultAcademicSessionId) {
        payload.defaultAcademicSessionId = null;
      }
      if (section === 'attendance') {
        payload.lateArrivalThresholdMins = Number(payload.lateArrivalThresholdMins || 15);
      }
      if (section === 'security') {
        payload.sessionTimeoutMins = Number(payload.sessionTimeoutMins || 60);
        payload.maxLoginAttempts = Number(payload.maxLoginAttempts || 5);
        payload.otpExpiryMins = Number(payload.otpExpiryMins || 5);
        payload.otpResendCooldownSecs = Number(payload.otpResendCooldownSecs || 45);
        payload.accountLockoutMins = Number(payload.accountLockoutMins || 15);
      }
      if (section === 'privacy') {
        payload.documentRetentionDays = Number(payload.documentRetentionDays || 1825);
        payload.auditLogRetentionDays = Number(payload.auditLogRetentionDays || 365);
      }
      if (section === 'system') {
        payload.defaultTablePageSize = Number(payload.defaultTablePageSize || 25);
        payload.autoRefreshSeconds = Number(payload.autoRefreshSeconds || 0);
      }

      await apiRequest(`/school/settings/${section}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setDirty(false);
      toast.show('Settings saved successfully', 'success');
      queryClient.invalidateQueries({ queryKey: ['school-settings-all'] });
      queryClient.invalidateQueries({ queryKey: ['school-settings-history'] });
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Failed to save settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    try {
      const target = section === 'users' ? 'security' : section === 'overview' || section === 'history' ? 'all' : section;
      await apiRequest('/school/settings/reset', {
        method: 'POST',
        body: JSON.stringify({ section: target }),
      });
      setResetConfirmOpen(false);
      setDirty(false);
      toast.show('Settings reset to defaults', 'success');
      queryClient.invalidateQueries({ queryKey: ['school-settings-all'] });
      queryClient.invalidateQueries({ queryKey: ['school-settings-history'] });
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Failed to reset settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExportRequest = async (
    exportType: 'SCHOOL_DATA' | 'STUDENT_DATA' | 'EMPLOYEE_DATA' | 'BACKUP_REQUEST'
  ) => {
    try {
      const res = await apiRequest<{ message: string }>('/school/settings/export-request', {
        method: 'POST',
        body: JSON.stringify({ exportType }),
      });
      toast.show(res.message, 'success');
      queryClient.invalidateQueries({ queryKey: ['school-settings-history'] });
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Export request failed', 'error');
    }
  };

  const activeNav = NAV_ITEMS.find((n) => n.key === section)!;
  const effectiveLang = userLangPref || settingsQuery.data?.general?.default_language || 'English';
  const showSaveBar =
    canManage && section !== 'overview' && section !== 'history';

  return (
    <View style={styles.container}>
      {/* Page Header */}
      <View style={[styles.headerRow, isMobile && { flexDirection: 'column', alignItems: 'flex-start' }]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.breadcrumb, { color: theme.textMuted }]}>
            Dashboard / School Setup / Settings
          </Text>
          <Text style={[TYPOGRAPHY.pageTitle, { color: theme.text }]}>
            {translateKey('settings.title', effectiveLang)}
          </Text>
          <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted, marginTop: 2 }]}>
            {translateKey('settings.subtitle', effectiveLang)}
          </Text>
        </View>
        {canManage && section !== 'overview' && section !== 'history' && (
          <Button
            title="Reset Default"
            variant="outline"
            icon={<RotateCcw size={15} color={theme.text} />}
            onPress={() => setResetConfirmOpen(true)}
          />
        )}
      </View>

      {/* Unsaved Changes Banner */}
      {dirty && (
        <View
          style={[
            styles.unsavedBanner,
            { backgroundColor: theme.warningLight, borderColor: theme.warning },
          ]}
        >
          <AlertCircle size={16} color={theme.warning} />
          <Text style={{ flex: 1, fontSize: 13, color: theme.text, fontFamily: FONT_FAMILY.medium }}>
            {translateKey('settings.unsaved', effectiveLang)}
          </Text>
          <Button
            title="Cancel"
            variant="ghost"
            onPress={() => loadSectionDraft(section, settingsQuery.data)}
          />
          <Button
            title="Save"
            variant="primary"
            loading={saving}
            onPress={handleSave}
          />
        </View>
      )}

      {/* Main Split Layout: Left Navigation on Desktop, Compact Horizontal Bar on Mobile */}
      <View style={[styles.layout, !isDesktop && { flexDirection: 'column' }]}>
        {isDesktop ? (
          <Card style={styles.sideNav}>
            {NAV_ITEMS.map((item) => {
              const active = section === item.key;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => setSection(item.key)}
                  style={[
                    styles.navItem,
                    {
                      backgroundColor: active ? theme.primaryLight : 'transparent',
                    },
                  ]}
                >
                  {item.icon(active ? theme.primary : theme.textMuted)}
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        fontSize: 13,
                        fontFamily: active ? FONT_FAMILY.semiBold : FONT_FAMILY.medium,
                        color: active ? theme.primaryDark : theme.text,
                      }}
                    >
                      {item.label}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </Card>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, paddingVertical: 4 }}
          >
            {NAV_ITEMS.map((item) => {
              const active = section === item.key;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => setSection(item.key)}
                  style={[
                    styles.mobileNavChip,
                    {
                      backgroundColor: active ? theme.primary : theme.surface,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  {item.icon(active ? '#FFFFFF' : theme.textMuted)}
                  <Text
                    style={{
                      fontSize: 12,
                      fontFamily: FONT_FAMILY.semiBold,
                      color: active ? '#FFFFFF' : theme.text,
                    }}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}

        {/* Right Content Area */}
        <View style={{ flex: 1, gap: SPACING.md }}>
          {settingsQuery.isLoading ? (
            <Skeleton height={320} />
          ) : (
            <>
              {/* Section Header Card */}
              <Card>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={[styles.sectionIcon, { backgroundColor: theme.primaryLight }]}>
                    {activeNav.icon(theme.primary)}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>
                      {activeNav.label}
                    </Text>
                    <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                      {activeNav.desc}
                    </Text>
                  </View>
                  {settingsQuery.data?.overview?.lastUpdated && (
                    <Text style={{ fontSize: 11, color: theme.textMuted }}>
                      Last updated by {settingsQuery.data.overview.lastUpdated.changed_by_name}
                    </Text>
                  )}
                </View>
              </Card>

              {/* SECTION: OVERVIEW */}
              {section === 'overview' && settingsQuery.data && (
                <View style={{ gap: SPACING.md }}>
                  <Card>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <View>
                        <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>
                          Configuration Completion
                        </Text>
                        <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                          {settingsQuery.data.overview.completedCount} of{' '}
                          {settingsQuery.data.overview.totalCount} core modules configured
                        </Text>
                      </View>
                      <Badge
                        label={`${settingsQuery.data.overview.completionPercentage}% Complete`}
                        tone={
                          settingsQuery.data.overview.completionPercentage >= 80
                            ? 'success'
                            : 'warning'
                        }
                      />
                    </View>
                    <View style={[styles.progressTrack, { backgroundColor: theme.surfaceMuted }]}>
                      <View
                        style={[
                          styles.progressFill,
                          {
                            width: `${settingsQuery.data.overview.completionPercentage}%`,
                            backgroundColor: theme.primary,
                          },
                        ]}
                      />
                    </View>
                  </Card>

                  <View style={styles.statusGrid}>
                    {settingsQuery.data.overview.statuses.map((st) => (
                      <Card key={st.key} style={styles.statusCard}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                          <Text style={{ fontSize: 14, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                            {st.label}
                          </Text>
                          <Badge
                            label={st.completed ? 'Configured' : 'Pending'}
                            tone={st.completed ? 'success' : 'warning'}
                          />
                        </View>
                        <View style={{ marginTop: 10, flexDirection: 'row', justifyContent: 'flex-end' }}>
                          <Button
                            title={st.completed ? 'Review' : 'Configure'}
                            variant="outline"
                            onPress={() => {
                              if (st.targetSection) setSection(st.targetSection);
                              else if (st.targetTab && onNavigate) onNavigate(st.targetTab);
                            }}
                          />
                        </View>
                      </Card>
                    ))}
                  </View>
                </View>
              )}

              {/* SECTION: GENERAL */}
              {section === 'general' && (
                <Card style={{ gap: 14 }}>
                  <Input
                    label="School Display Name"
                    value={draft.displayName}
                    onChangeText={(v) => updateField('displayName', v)}
                    placeholder="e.g., Sunrise Public School"
                  />
                  <Input
                    label="Official School Name"
                    value={draft.officialName}
                    onChangeText={(v) => updateField('officialName', v)}
                    placeholder="Legal / Registered school name"
                  />
                  <OptionChips
                    label="Default Language"
                    value={draft.defaultLanguage}
                    onChange={(v) => updateField('defaultLanguage', v)}
                    options={[
                      { value: 'English', label: 'English' },
                      { value: 'Hindi', label: 'Hindi' },
                      { value: 'Punjabi', label: 'Punjabi' },
                    ]}
                  />
                  <Input
                    label="Secondary Language (optional)"
                    value={draft.secondaryLanguage}
                    onChangeText={(v) => updateField('secondaryLanguage', v)}
                    placeholder="e.g., Hindi"
                  />
                  <OptionChips
                    label="Default Currency"
                    value={draft.defaultCurrency}
                    onChange={(v) => updateField('defaultCurrency', v)}
                    options={[
                      { value: 'INR', label: 'INR (₹)' },
                      { value: 'USD', label: 'USD ($)' },
                      { value: 'AED', label: 'AED' },
                    ]}
                  />
                  <Input
                    label="Country"
                    value={draft.country}
                    onChangeText={(v) => updateField('country', v)}
                  />
                  <OptionChips
                    label="Timezone"
                    value={draft.timezone}
                    onChange={(v) => updateField('timezone', v)}
                    options={[
                      { value: 'Asia/Kolkata', label: 'Asia/Kolkata (IST)' },
                      { value: 'Asia/Dubai', label: 'Asia/Dubai (GST)' },
                      { value: 'UTC', label: 'UTC' },
                    ]}
                  />
                  <OptionChips
                    label="Date Format"
                    value={draft.dateFormat}
                    onChange={(v) => updateField('dateFormat', v)}
                    options={[
                      { value: 'DD/MM/YYYY', label: 'DD/MM/YYYY' },
                      { value: 'MM/DD/YYYY', label: 'MM/DD/YYYY' },
                      { value: 'YYYY-MM-DD', label: 'YYYY-MM-DD' },
                    ]}
                  />
                  <OptionChips
                    label="Time Format"
                    value={draft.timeFormat}
                    onChange={(v) => updateField('timeFormat', v)}
                    options={[
                      { value: '12-hour', label: '12-hour' },
                      { value: '24-hour', label: '24-hour' },
                    ]}
                  />
                  <OptionChips
                    label="First Day of Week"
                    value={draft.firstDayOfWeek}
                    onChange={(v) => updateField('firstDayOfWeek', v)}
                    options={[
                      { value: 'Monday', label: 'Monday' },
                      { value: 'Sunday', label: 'Sunday' },
                      { value: 'Saturday', label: 'Saturday' },
                    ]}
                  />
                  {(settingsQuery.data?.sessions || []).length > 0 && (
                    <OptionChips
                      label="Default Academic Session"
                      value={draft.defaultAcademicSessionId || ''}
                      onChange={(v) => updateField('defaultAcademicSessionId', v)}
                      options={settingsQuery.data!.sessions.map((s) => ({
                        value: s.id,
                        label: s.is_active ? `${s.name} (Active)` : s.name,
                      }))}
                    />
                  )}
                </Card>
              )}

              {/* SECTION: LOCALIZATION */}
              {section === 'localization' && (
                <View style={{ gap: SPACING.md }}>
                  <Card style={{ gap: 12 }}>
                    <ToggleRow
                      label="Allow Individual User Language Override"
                      subtitle="Changing school default language will never override a user's personal language choice."
                      value={draft.allowUserLanguageOverride}
                      onValueChange={(v) => updateField('allowUserLanguageOverride', v)}
                    />
                    <ToggleRow
                      label="Date Localization"
                      value={draft.dateLocalization}
                      onValueChange={(v) => updateField('dateLocalization', v)}
                    />
                    <ToggleRow
                      label="Number Localization"
                      value={draft.numberLocalization}
                      onValueChange={(v) => updateField('numberLocalization', v)}
                    />
                    <ToggleRow
                      label="Currency Formatting"
                      value={draft.currencyFormatting}
                      onValueChange={(v) => updateField('currencyFormatting', v)}
                    />
                    <ToggleRow
                      label="Timezone-Aware Display"
                      value={draft.timezoneAwareDisplay}
                      onValueChange={(v) => updateField('timezoneAwareDisplay', v)}
                    />
                  </Card>

                  <Card style={{ gap: 10 }}>
                    <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>
                      My Personal Language & Live Formatting Preview
                    </Text>
                    <OptionChips
                      label="Personal Language Preference (Saved Per User)"
                      value={userLangPref || 'SCHOOL_DEFAULT'}
                      onChange={async (v) => {
                        const next = v === 'SCHOOL_DEFAULT' ? null : v;
                        setUserLangPref(next);
                        await setUserLanguagePreference(next);
                        toast.show('Personal language preference updated', 'success');
                      }}
                      options={[
                        { value: 'SCHOOL_DEFAULT', label: 'Use School Default' },
                        { value: 'English', label: 'English' },
                        { value: 'Hindi', label: 'Hindi' },
                        { value: 'Punjabi', label: 'Punjabi' },
                      ]}
                    />
                    <View style={[styles.previewBox, { backgroundColor: theme.surfaceMuted }]}>
                      <Text style={{ fontSize: 12, color: theme.textMuted }}>
                        Date: {formatSchoolDate(new Date(), effectiveLang, settingsQuery.data?.general?.timezone)}
                      </Text>
                      <Text style={{ fontSize: 12, color: theme.textMuted }}>
                        Currency: {formatSchoolCurrency(125000, settingsQuery.data?.general?.default_currency, settingsQuery.data?.general?.number_format)}
                      </Text>
                      <Text style={{ fontSize: 12, color: theme.textMuted }}>
                        Number: {formatSchoolNumber(1234567, settingsQuery.data?.general?.number_format)}
                      </Text>
                    </View>
                  </Card>
                </View>
              )}

              {/* SECTION: ACADEMIC */}
              {section === 'academic' && (
                <Card style={{ gap: 14 }}>
                  <OptionChips
                    label="Default Student Promotion Behaviour"
                    value={draft.defaultPromotionBehavior}
                    onChange={(v) => updateField('defaultPromotionBehavior', v)}
                    options={[
                      { value: 'MANUAL_REVIEW', label: 'Manual Review' },
                      { value: 'AUTO_PROMOTE_ELIGIBLE', label: 'Auto-Promote Eligible' },
                      { value: 'PRINCIPAL_APPROVAL', label: 'Principal Approval' },
                    ]}
                  />
                  <OptionChips
                    label="Attendance Working-Day Rules"
                    value={draft.attendanceWorkingDayRules}
                    onChange={(v) => updateField('attendanceWorkingDayRules', v)}
                    options={[
                      { value: 'CALENDAR_BASED', label: 'Calendar Based' },
                      { value: 'STRICT_WEEKDAY', label: 'Strict Weekday' },
                      { value: 'CUSTOM', label: 'Custom' },
                    ]}
                  />
                  <OptionChips
                    label="Examination Grading Preference"
                    value={draft.examGradingPreference}
                    onChange={(v) => updateField('examGradingPreference', v)}
                    options={[
                      { value: 'PERCENTAGE_AND_GRADE', label: 'Percentage + Grade' },
                      { value: 'GRADE_ONLY', label: 'Grade Only' },
                      { value: 'CGPA', label: 'CGPA' },
                      { value: 'MARKS_ONLY', label: 'Marks Only' },
                    ]}
                  />
                  <OptionChips
                    label="Result Publication Preference"
                    value={draft.resultPublicationPreference}
                    onChange={(v) => updateField('resultPublicationPreference', v)}
                    options={[
                      { value: 'ADMIN_APPROVAL', label: 'Admin Approval' },
                      { value: 'DIRECT_BY_CLASS_TEACHER', label: 'Class Teacher' },
                      { value: 'SCHEDULED', label: 'Scheduled' },
                    ]}
                  />
                  <OptionChips
                    label="Student Ranking Visibility"
                    value={draft.studentRankingVisibility}
                    onChange={(v) => updateField('studentRankingVisibility', v)}
                    options={[
                      { value: 'DISABLED', label: 'Disabled' },
                      { value: 'CLASS_ONLY', label: 'Class Only' },
                      { value: 'SCHOOL_WIDE', label: 'School-wide' },
                      { value: 'AUTHORIZED_USERS_ONLY', label: 'Authorized Only' },
                    ]}
                  />
                  <ToggleRow
                    label="Parent Result Access"
                    value={draft.parentResultAccess}
                    onValueChange={(v) => updateField('parentResultAccess', v)}
                  />
                  <OptionChips
                    label="Homework Visibility"
                    value={draft.homeworkVisibility}
                    onChange={(v) => updateField('homeworkVisibility', v)}
                    options={[
                      { value: 'STUDENTS_AND_PARENTS', label: 'Students & Parents' },
                      { value: 'STUDENTS_ONLY', label: 'Students Only' },
                      { value: 'STAFF_ONLY', label: 'Staff Only' },
                    ]}
                  />
                  <OptionChips
                    label="Syllabus Progress Visibility"
                    value={draft.syllabusProgressVisibility}
                    onChange={(v) => updateField('syllabusProgressVisibility', v)}
                    options={[
                      { value: 'STUDENTS_AND_PARENTS', label: 'Students & Parents' },
                      { value: 'STUDENTS_ONLY', label: 'Students Only' },
                      { value: 'STAFF_ONLY', label: 'Staff Only' },
                    ]}
                  />
                </Card>
              )}

              {/* SECTION: ATTENDANCE */}
              {section === 'attendance' && (
                <Card style={{ gap: 14 }}>
                  <View style={[styles.infoBanner, { backgroundColor: theme.primaryLight }]}>
                    <Clock size={16} color={theme.primary} />
                    <Text style={{ flex: 1, fontSize: 12, color: theme.primaryDark }}>
                      Students are never automatically marked Absent when attendance has not yet been submitted.
                    </Text>
                  </View>
                  <OptionChips
                    label="Attendance Marking Method"
                    value={draft.markingMethod}
                    onChange={(v) => updateField('markingMethod', v)}
                    options={[
                      { value: 'DAILY', label: 'Daily' },
                      { value: 'PERIOD_WISE', label: 'Period-wise' },
                      { value: 'BIOMETRIC_ASSISTED', label: 'Biometric Assisted' },
                    ]}
                  />
                  <OptionChips
                    label="Default Attendance Status (Before Submission)"
                    value={draft.defaultStatus}
                    onChange={(v) => updateField('defaultStatus', v)}
                    options={[
                      { value: 'UNMARKED', label: 'Unmarked (Recommended)' },
                      { value: 'PRESENT', label: 'Present' },
                      { value: 'LATE', label: 'Late' },
                      { value: 'HALF_DAY', label: 'Half Day' },
                      { value: 'ON_LEAVE', label: 'On Leave' },
                    ]}
                  />
                  <Input
                    label="Attendance Cut-off Time"
                    value={draft.cutoffTime}
                    onChangeText={(v) => updateField('cutoffTime', v)}
                    placeholder="10:30"
                  />
                  <Input
                    label="Late Arrival Threshold (Minutes)"
                    value={draft.lateArrivalThresholdMins}
                    onChangeText={(v) => updateField('lateArrivalThresholdMins', v)}
                    keyboardType="numeric"
                  />
                  <Input
                    label="Half-Day Rules"
                    value={draft.halfDayRules}
                    onChangeText={(v) => updateField('halfDayRules', v)}
                  />
                  <OptionChips
                    label="Attendance Correction Permission"
                    value={draft.correctionPermission}
                    onChange={(v) => updateField('correctionPermission', v)}
                    options={[
                      { value: 'CLASS_TEACHER_SAME_DAY', label: 'Class Teacher (Same Day)' },
                      { value: 'TEACHER_WITH_APPROVAL', label: 'Teacher + Approval' },
                      { value: 'ADMIN_ONLY', label: 'Admin Only' },
                    ]}
                  />
                  <OptionChips
                    label="Attendance Locking Policy"
                    value={draft.lockingPolicy}
                    onChange={(v) => updateField('lockingPolicy', v)}
                    options={[
                      { value: 'LOCK_SAME_DAY', label: 'Lock Same Day' },
                      { value: 'LOCK_AFTER_48_HOURS', label: 'Lock After 48 Hours' },
                      { value: 'LOCK_END_OF_MONTH', label: 'Lock End of Month' },
                    ]}
                  />
                  <ToggleRow
                    label="Parent Absence Notification"
                    value={draft.parentAbsenceNotification}
                    onValueChange={(v) => updateField('parentAbsenceNotification', v)}
                  />
                  <Input
                    label="Attendance Reminder Schedule"
                    value={draft.reminderSchedule}
                    onChangeText={(v) => updateField('reminderSchedule', v)}
                    placeholder="10:00"
                  />
                </Card>
              )}

              {/* SECTION: NOTIFICATIONS */}
              {section === 'notifications' && (
                <Card style={{ gap: 12 }}>
                  <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Delivery Channels</Text>
                  <ToggleRow label="In-App Notifications" value={draft.channelInApp} onValueChange={(v) => updateField('channelInApp', v)} />
                  <ToggleRow label="Push Notifications" value={draft.channelPush} onValueChange={(v) => updateField('channelPush', v)} />
                  <ToggleRow label="Email Notifications" value={draft.channelEmail} onValueChange={(v) => updateField('channelEmail', v)} />
                  <ToggleRow label="SMS Notifications" value={draft.channelSms} onValueChange={(v) => updateField('channelSms', v)} />

                  <Text style={[TYPOGRAPHY.label, { color: theme.text, marginTop: 8 }]}>
                    Notification Categories
                  </Text>
                  <ToggleRow label="Attendance Alerts" value={draft.attendanceAlerts} onValueChange={(v) => updateField('attendanceAlerts', v)} />
                  <ToggleRow label="Homework Alerts" value={draft.homeworkAlerts} onValueChange={(v) => updateField('homeworkAlerts', v)} />
                  <ToggleRow label="Fee Reminders" value={draft.feeReminders} onValueChange={(v) => updateField('feeReminders', v)} />
                  <ToggleRow label="Leave Approval Updates" value={draft.leaveApprovalUpdates} onValueChange={(v) => updateField('leaveApprovalUpdates', v)} />
                  <ToggleRow label="Holiday Announcements" value={draft.holidayAnnouncements} onValueChange={(v) => updateField('holidayAnnouncements', v)} />
                  <ToggleRow label="Examination Notifications" value={draft.examNotifications} onValueChange={(v) => updateField('examNotifications', v)} />
                  <ToggleRow label="Event Notifications" value={draft.eventNotifications} onValueChange={(v) => updateField('eventNotifications', v)} />

                  <Input
                    label="Quiet Hours Start (HH:mm)"
                    value={draft.quietHoursStart}
                    onChangeText={(v) => updateField('quietHoursStart', v)}
                  />
                  <Input
                    label="Quiet Hours End (HH:mm)"
                    value={draft.quietHoursEnd}
                    onChangeText={(v) => updateField('quietHoursEnd', v)}
                  />
                  <OptionChips
                    label="Delivery Preference"
                    value={draft.deliveryPreference}
                    onChange={(v) => updateField('deliveryPreference', v)}
                    options={[
                      { value: 'IMMEDIATE', label: 'Immediate' },
                      { value: 'BATCHED_DIGEST', label: 'Batched Digest' },
                      { value: 'RESPECT_QUIET_HOURS', label: 'Respect Quiet Hours' },
                    ]}
                  />
                </Card>
              )}

              {/* SECTION: SECURITY */}
              {section === 'security' && (
                <Card style={{ gap: 14 }}>
                  <View style={[styles.infoBanner, { backgroundColor: theme.primaryLight }]}>
                    <ShieldCheck size={16} color={theme.primary} />
                    <Text style={{ flex: 1, fontSize: 12, color: theme.primaryDark }}>
                      Platform security limits are centrally enforced (Session 15-240m, Attempts 3-10, OTP 2-15m).
                    </Text>
                  </View>
                  <Input
                    label="Session Timeout (Minutes, 15 - 240)"
                    value={draft.sessionTimeoutMins}
                    onChangeText={(v) => updateField('sessionTimeoutMins', v)}
                    keyboardType="numeric"
                  />
                  <Input
                    label="Maximum Login Attempts (3 - 10)"
                    value={draft.maxLoginAttempts}
                    onChangeText={(v) => updateField('maxLoginAttempts', v)}
                    keyboardType="numeric"
                  />
                  <Input
                    label="OTP Expiry Policy (Minutes, 2 - 15)"
                    value={draft.otpExpiryMins}
                    onChangeText={(v) => updateField('otpExpiryMins', v)}
                    keyboardType="numeric"
                  />
                  <Input
                    label="OTP Resend Cooldown (Seconds, 30 - 120)"
                    value={draft.otpResendCooldownSecs}
                    onChangeText={(v) => updateField('otpResendCooldownSecs', v)}
                    keyboardType="numeric"
                  />
                  <Input
                    label="Account Lockout Duration (Minutes, 5 - 60)"
                    value={draft.accountLockoutMins}
                    onChangeText={(v) => updateField('accountLockoutMins', v)}
                    keyboardType="numeric"
                  />
                  <ToggleRow label="Active Session Visibility" value={draft.activeSessionVisibility} onValueChange={(v) => updateField('activeSessionVisibility', v)} />
                  <ToggleRow label="Device Session Management" value={draft.deviceSessionManagement} onValueChange={(v) => updateField('deviceSessionManagement', v)} />
                  <ToggleRow label="Login History Tracking" value={draft.loginHistoryEnabled} onValueChange={(v) => updateField('loginHistoryEnabled', v)} />
                  <ToggleRow label="Suspicious Login Alerts" value={draft.suspiciousLoginAlerts} onValueChange={(v) => updateField('suspiciousLoginAlerts', v)} />
                </Card>
              )}

              {/* SECTION: USERS & ROLES */}
              {section === 'users' && (
                <Card style={{ gap: 14 }}>
                  <OptionChips
                    label="Default New Employee Role"
                    value={draft.defaultNewEmployeeRole}
                    onChange={(v) => updateField('defaultNewEmployeeRole', v)}
                    options={[
                      { value: 'SCHOOL_STAFF', label: 'School Staff' },
                      { value: 'TEACHER', label: 'Teacher' },
                      { value: 'ACCOUNTANT', label: 'Accountant' },
                    ]}
                  />
                  <ToggleRow
                    label="Default Parent Portal Access"
                    value={draft.defaultParentAccess}
                    onValueChange={(v) => updateField('defaultParentAccess', v)}
                  />
                  <ToggleRow
                    label="Student Account Availability"
                    value={draft.studentAccountAvailability}
                    onValueChange={(v) => updateField('studentAccountAvailability', v)}
                  />
                  <OptionChips
                    label="Employee Invitation Policy"
                    value={draft.employeeInvitationPolicy}
                    onChange={(v) => updateField('employeeInvitationPolicy', v)}
                    options={[
                      { value: 'ADMIN_INVITE_ONLY', label: 'Admin Invite Only' },
                      { value: 'DEPARTMENT_HEAD_RECOMMEND', label: 'Dept Head Recommend' },
                    ]}
                  />
                  <ToggleRow
                    label="Parent-Student Linking Approval Required"
                    value={draft.parentStudentLinkingApproval}
                    onValueChange={(v) => updateField('parentStudentLinkingApproval', v)}
                  />
                  <ToggleRow
                    label="Role Assignment Approval Required"
                    value={draft.roleAssignmentApproval}
                    onValueChange={(v) => updateField('roleAssignmentApproval', v)}
                  />
                  <OptionChips
                    label="Account Activation Policy"
                    value={draft.accountActivationPolicy}
                    onChange={(v) => updateField('accountActivationPolicy', v)}
                    options={[
                      { value: 'VERIFIED_ADMIN_APPROVAL', label: 'Verified Admin Approval' },
                      { value: 'AUTO_ON_OTP_VERIFY', label: 'Auto on OTP Verify' },
                    ]}
                  />
                </Card>
              )}

              {/* SECTION: DATA & PRIVACY */}
              {section === 'privacy' && (
                <View style={{ gap: SPACING.md }}>
                  <Card style={{ gap: 14 }}>
                    <Text style={{ fontSize: 13, color: theme.textMuted }}>
                      Storage Region: {settingsQuery.data?.privacy?.storage_region || 'ap-south-1 (India)'}
                    </Text>
                    <Input
                      label="Document Retention Policy (Days, 365 - 3650)"
                      value={draft.documentRetentionDays}
                      onChangeText={(v) => updateField('documentRetentionDays', v)}
                      keyboardType="numeric"
                    />
                    <Input
                      label="Audit Log Retention (Days, 90 - 3650)"
                      value={draft.auditLogRetentionDays}
                      onChangeText={(v) => updateField('auditLogRetentionDays', v)}
                      keyboardType="numeric"
                    />
                    <OptionChips
                      label="Data Export Permissions"
                      value={draft.dataExportPermission}
                      onChange={(v) => updateField('dataExportPermission', v)}
                      options={[
                        { value: 'SCHOOL_SUPER_ADMIN_ONLY', label: 'School Super Admin Only' },
                        { value: 'AUTHORIZED_OFFICE_STAFF', label: 'Authorized Staff' },
                      ]}
                    />
                    <ToggleRow
                      label="Require Export Approval"
                      value={draft.requireExportApproval}
                      onValueChange={(v) => updateField('requireExportApproval', v)}
                    />
                    <ToggleRow
                      label="Allow Student Data Export"
                      value={draft.allowStudentExport}
                      onValueChange={(v) => updateField('allowStudentExport', v)}
                    />
                    <ToggleRow
                      label="Allow Employee Data Export"
                      value={draft.allowEmployeeExport}
                      onValueChange={(v) => updateField('allowEmployeeExport', v)}
                    />
                  </Card>

                  {canManage && (
                    <Card style={{ gap: 10 }}>
                      <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>
                        Audited Export & Backup Requests
                      </Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                        <Button title="Export School Data" variant="outline" onPress={() => handleExportRequest('SCHOOL_DATA')} />
                        <Button title="Student Data Export" variant="outline" onPress={() => handleExportRequest('STUDENT_DATA')} />
                        <Button title="Employee Data Export" variant="outline" onPress={() => handleExportRequest('EMPLOYEE_DATA')} />
                        <Button title="Request Backup" variant="secondary" onPress={() => handleExportRequest('BACKUP_REQUEST')} />
                      </View>
                    </Card>
                  )}
                </View>
              )}

              {/* SECTION: WORKFLOWS */}
              {section === 'workflows' && (
                <Card style={{ gap: 14 }}>
                  <ToggleRow
                    label="Admission Approval Required"
                    value={draft.admissionApprovalRequired}
                    onValueChange={(v) => updateField('admissionApprovalRequired', v)}
                  />
                  <ToggleRow
                    label="Parent Verification Required"
                    value={draft.parentVerificationRequired}
                    onValueChange={(v) => updateField('parentVerificationRequired', v)}
                  />
                  <Input
                    label="Student ID Generation Pattern"
                    value={draft.studentIdPattern}
                    onChangeText={(v) => updateField('studentIdPattern', v)}
                  />
                  <OptionChips
                    label="Leave Approval Workflow"
                    value={draft.leaveApprovalWorkflow}
                    onChange={(v) => updateField('leaveApprovalWorkflow', v)}
                    options={[
                      { value: 'SINGLE_LEVEL', label: 'Single Level' },
                      { value: 'MULTI_LEVEL', label: 'Multi-Level' },
                      { value: 'AUTO_APPROVE_SHORT', label: 'Auto-Approve Short' },
                    ]}
                  />
                  <OptionChips
                    label="Default Leave Approver"
                    value={draft.leaveDefaultApprover}
                    onChange={(v) => updateField('leaveDefaultApprover', v)}
                    options={[
                      { value: 'PRINCIPAL', label: 'Principal' },
                      { value: 'VICE_PRINCIPAL', label: 'Vice Principal' },
                      { value: 'DEPARTMENT_HEAD', label: 'Dept Head' },
                      { value: 'HR_ADMIN', label: 'HR Admin' },
                    ]}
                  />
                  <Input
                    label="Late Fee Rules"
                    value={draft.lateFeeRules}
                    onChangeText={(v) => updateField('lateFeeRules', v)}
                  />
                  <OptionChips
                    label="Fee Reminder Preference"
                    value={draft.feeReminderPreference}
                    onChange={(v) => updateField('feeReminderPreference', v)}
                    options={[
                      { value: '3_DAYS_BEFORE_DUE', label: '3 Days Before' },
                      { value: '7_DAYS_BEFORE_DUE', label: '7 Days Before' },
                      { value: 'ON_DUE_DATE', label: 'On Due Date' },
                    ]}
                  />
                  <Input
                    label="Receipt Number Format"
                    value={draft.receiptNumberFormat}
                    onChangeText={(v) => updateField('receiptNumberFormat', v)}
                  />
                  <ToggleRow
                    label="Student Document Verification Required"
                    value={draft.studentDocumentVerification}
                    onValueChange={(v) => updateField('studentDocumentVerification', v)}
                  />
                  <ToggleRow
                    label="Employee Document Verification Required"
                    value={draft.employeeDocumentVerification}
                    onValueChange={(v) => updateField('employeeDocumentVerification', v)}
                  />
                </Card>
              )}

              {/* SECTION: SYSTEM */}
              {section === 'system' && (
                <Card style={{ gap: 14 }}>
                  <OptionChips
                    label="Default Dashboard View"
                    value={draft.defaultDashboardView}
                    onChange={(v) => updateField('defaultDashboardView', v)}
                    options={[
                      { value: 'OVERVIEW', label: 'Overview' },
                      { value: 'ATTENDANCE_FOCUS', label: 'Attendance Focus' },
                      { value: 'FINANCE_FOCUS', label: 'Finance Focus' },
                    ]}
                  />
                  <OptionChips
                    label="Sidebar Behaviour"
                    value={draft.sidebarBehaviour}
                    onChange={(v) => updateField('sidebarBehaviour', v)}
                    options={[
                      { value: 'EXPANDED', label: 'Expanded' },
                      { value: 'COLLAPSED', label: 'Collapsed' },
                      { value: 'AUTO', label: 'Auto' },
                    ]}
                  />
                  <Input
                    label="Default Table Page Size (10 - 100)"
                    value={draft.defaultTablePageSize}
                    onChangeText={(v) => updateField('defaultTablePageSize', v)}
                    keyboardType="numeric"
                  />
                  <OptionChips
                    label="Default Search Behaviour"
                    value={draft.defaultSearchBehaviour}
                    onChange={(v) => updateField('defaultSearchBehaviour', v)}
                    options={[
                      { value: 'INSTANT', label: 'Instant' },
                      { value: 'ON_SUBMIT', label: 'On Submit' },
                    ]}
                  />
                  <Input
                    label="Automatic Data Refresh (Seconds, 0 = off)"
                    value={draft.autoRefreshSeconds}
                    onChangeText={(v) => updateField('autoRefreshSeconds', v)}
                    keyboardType="numeric"
                  />
                  <ToggleRow
                    label="Display School Branding in Header"
                    value={draft.schoolBrandingDisplay}
                    onValueChange={(v) => updateField('schoolBrandingDisplay', v)}
                  />
                  <ToggleRow
                    label="Maintenance Notifications"
                    value={draft.maintenanceNotificationEnabled}
                    onValueChange={(v) => updateField('maintenanceNotificationEnabled', v)}
                  />
                </Card>
              )}

              {/* SECTION: AUDIT HISTORY */}
              {section === 'history' && (
                <Card style={{ gap: 10 }}>
                  {historyQuery.isLoading ? (
                    <Skeleton height={180} />
                  ) : (historyQuery.data?.history || []).length === 0 ? (
                    <EmptyState
                      icon={<History size={28} color={theme.textMuted} />}
                      title="No settings changes yet"
                      description="Updates to school settings will appear here with actor and timestamp."
                    />
                  ) : (
                    (historyQuery.data?.history || []).map((h) => (
                      <View key={h.id} style={[styles.historyRow, { borderColor: theme.border }]}>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 14, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                            {h.section.toUpperCase()} • {h.action}
                          </Text>
                          <Text style={{ fontSize: 12, color: theme.textMuted }}>
                            By {h.changed_by_name || 'Admin'} •{' '}
                            {new Date(h.created_at).toLocaleString()}
                          </Text>
                        </View>
                        <CheckCircle2 size={16} color={theme.success} />
                      </View>
                    ))
                  )}
                </Card>
              )}

              {/* Bottom Action Bar */}
              {showSaveBar && (
                <View style={styles.actionBar}>
                  <Button
                    title="Cancel"
                    variant="outline"
                    onPress={() => loadSectionDraft(section, settingsQuery.data)}
                  />
                  <Button
                    title={translateKey('settings.save', effectiveLang)}
                    variant="primary"
                    icon={<Save size={16} color="#FFFFFF" />}
                    loading={saving}
                    onPress={handleSave}
                  />
                </View>
              )}
            </>
          )}
        </View>
      </View>

      {/* Reset Confirmation Modal */}
      <ModalDialog
        visible={resetConfirmOpen}
        title="Reset Settings to Default?"
        subtitle={`This will restore default values for ${activeNav.label} and record an audit entry.`}
        onClose={() => setResetConfirmOpen(false)}
        confirmLabel="Reset to Default"
        confirmDanger
        loading={saving}
        onConfirm={handleReset}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SPACING.md,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.md,
  },
  breadcrumb: {
    fontSize: 12,
    fontFamily: FONT_FAMILY.medium,
    marginBottom: 4,
  },
  unsavedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  layout: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  sideNav: {
    width: 240,
    padding: 8,
    gap: 4,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
  },
  mobileNavChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  sectionIcon: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    marginTop: 12,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  statusGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  statusCard: {
    flex: 1,
    minWidth: 230,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: RADIUS.md,
    padding: 12,
  },
  previewBox: {
    borderRadius: RADIUS.md,
    padding: 12,
    gap: 4,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  actionBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
});
