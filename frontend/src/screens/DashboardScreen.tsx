import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  ArrowRight,
  Bell,
  BookOpen,
  Building2,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  Clock,
  CreditCard,
  GraduationCap,
  Megaphone,
  Palette,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  UserX,
} from 'lucide-react-native';
import { AppTab } from '../components/layout/AppShell';
import { Badge, Button, Card, EmptyState, Skeleton, StatCard } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { apiRequest } from '../services/api';
import { FONT_FAMILY, RADIUS, SPACING, TYPOGRAPHY } from '../theme/tokens';

interface Props {
  onNavigate: (tab: AppTab) => void;
}

interface OverviewResponse {
  school: { id: string; name: string; code: string; is_active: boolean } | null;
  currentSession: string;
  kpis: {
    totalStudents: number;
    totalTeachers: number;
    totalStaff: number;
    presentToday: number;
    absentToday: number;
    lateToday: number;
    markedToday: number;
    attendancePercentage: number | null;
    pendingFeeCollection: number | null;
    activeClasses: number;
  };
  permissions: { canViewFees: boolean };
}

interface AttendanceResponse {
  totalStudents: number;
  present: number;
  absent: number;
  late: number;
  halfDay: number;
  marked: number;
  unmarked: number;
  percentage: number | null;
}

interface DistributionResponse {
  distribution: { class_name: string; section: string; count: number }[];
}

interface FeeSummaryResponse {
  summary: {
    today_collection: number;
    monthly_collection: number;
    pending_fees: number;
    overdue_fees: number;
  };
  recentPayments: { id: string; title: string; amount: number; status: string }[];
}

interface ActivitiesResponse {
  activities: {
    id: string;
    title: string;
    description: string | null;
    department: string;
    actor_name: string | null;
    created_at: string;
  }[];
}

interface EventsResponse {
  events: { id: string; title: string; category: string; event_date: string; status: string }[];
}

interface ApprovalsResponse {
  counts: { student_leaves: number; staff_leaves: number; total: number };
  approvals: {
    id: string;
    applicant_name: string;
    applicant_type: string;
    reason: string | null;
    priority: string;
  }[];
}

function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good Morning';
  if (hr < 17) return 'Good Afternoon';
  return 'Good Evening';
}

export function DashboardScreen({ onNavigate }: Props) {
  const { user, token, hasPermission } = useAuth();
  const { theme } = useTheme();
  const { isMobile } = useResponsive();
  const [dateRange, setDateRange] = useState<'today' | '7d' | '30d'>('today');

  const isSchoolUser = Boolean(user?.schoolId);

  const overviewQuery = useQuery({
    queryKey: ['dashboard-overview', user?.schoolId, dateRange],
    queryFn: () => apiRequest<OverviewResponse>('/school/dashboard/overview', {}, token),
    enabled: Boolean(token && isSchoolUser),
  });

  const attendanceQuery = useQuery({
    queryKey: ['dashboard-attendance', user?.schoolId],
    queryFn: () => apiRequest<AttendanceResponse>('/school/dashboard/attendance', {}, token),
    enabled: Boolean(token && isSchoolUser),
  });

  const distributionQuery = useQuery({
    queryKey: ['dashboard-distribution', user?.schoolId],
    queryFn: () =>
      apiRequest<DistributionResponse>('/school/dashboard/student-distribution', {}, token),
    enabled: Boolean(token && isSchoolUser),
  });

  const canViewFees = hasPermission('fees:read') || hasPermission('fees:manage');
  const feesQuery = useQuery({
    queryKey: ['dashboard-fees', user?.schoolId],
    queryFn: () => apiRequest<FeeSummaryResponse>('/school/dashboard/fee-summary', {}, token),
    enabled: Boolean(token && isSchoolUser && canViewFees),
  });

  const activitiesQuery = useQuery({
    queryKey: ['dashboard-activities', user?.schoolId],
    queryFn: () => apiRequest<ActivitiesResponse>('/school/dashboard/activities', {}, token),
    enabled: Boolean(token && isSchoolUser),
  });

  const eventsQuery = useQuery({
    queryKey: ['dashboard-events', user?.schoolId],
    queryFn: () => apiRequest<EventsResponse>('/school/dashboard/upcoming-events', {}, token),
    enabled: Boolean(token && isSchoolUser),
  });

  const approvalsQuery = useQuery({
    queryKey: ['dashboard-approvals', user?.schoolId],
    queryFn: () => apiRequest<ApprovalsResponse>('/school/dashboard/pending-approvals', {}, token),
    enabled: Boolean(token && isSchoolUser),
  });

  if (!user) return null;

  // Platform Super Admin view (no single schoolId)
  if (!isSchoolUser) {
    return (
      <View style={styles.page}>
        <Text style={[TYPOGRAPHY.pageHeading, { color: theme.text }]}>
          Platform Super Admin
        </Text>
        <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted }]}>
          Manage registered schools, onboarding, and platform settings.
        </Text>
        <View style={[styles.twoCol, isMobile && styles.colStack]}>
          <Pressable style={{ flex: 1 }} onPress={() => onNavigate('schools')}>
            <Card style={styles.actionCard}>
              <Building2 size={22} color={theme.primary} />
              <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>
                Manage Schools
              </Text>
              <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted }]}>
                Onboard new schools and assign School Super Admins
              </Text>
            </Card>
          </Pressable>
          <Pressable style={{ flex: 1 }} onPress={() => onNavigate('users')}>
            <Card style={styles.actionCard}>
              <Users size={22} color={theme.teal} />
              <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>
                Platform Users
              </Text>
              <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted }]}>
                View all registered users across schools
              </Text>
            </Card>
          </Pressable>
        </View>
      </View>
    );
  }

  function handleRefresh() {
    overviewQuery.refetch();
    attendanceQuery.refetch();
    distributionQuery.refetch();
    activitiesQuery.refetch();
    eventsQuery.refetch();
    approvalsQuery.refetch();
    if (canViewFees) feesQuery.refetch();
  }

  const todayFormatted = new Date().toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const overview = overviewQuery.data;
  const kpis = overview?.kpis;
  const att = attendanceQuery.data;

  const quickActions: {
    title: string;
    desc: string;
    tab: AppTab;
    icon: React.ReactNode;
    show: boolean;
  }[] = [
    {
      title: 'Add Student',
      desc: 'Register new admission',
      tab: 'students',
      icon: <UserPlus size={19} color={theme.primary} />,
      show: hasPermission('students:manage'),
    },
    {
      title: 'Add Teacher & Staff',
      desc: 'Assign custom school role',
      tab: 'users',
      icon: <Users size={19} color={theme.teal} />,
      show: hasPermission('users:manage'),
    },
    {
      title: 'Mark Attendance',
      desc: 'Daily class attendance',
      tab: 'attendance',
      icon: <CalendarCheck size={19} color={theme.success} />,
      show: hasPermission('attendance:mark'),
    },
    {
      title: 'Create Homework',
      desc: 'Assign classwork & notes',
      tab: 'homework',
      icon: <BookOpen size={19} color={theme.warning} />,
      show: hasPermission('homework:manage'),
    },
    {
      title: 'Custom Roles',
      desc: 'Teacher, Library, Accountant',
      tab: 'roles',
      icon: <ShieldCheck size={19} color={theme.purple} />,
      show: hasPermission('roles:manage'),
    },
    {
      title: 'School Branding',
      desc: 'Colors & white-label theme',
      tab: 'theme',
      icon: <Palette size={19} color={theme.primary} />,
      show: user.userType === 'SCHOOL_SUPER_ADMIN',
    },
  ].filter((a) => a.show);

  return (
    <View style={styles.page}>
      {/* 1. Dashboard Header */}
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 220 }}>
          <Text style={[TYPOGRAPHY.pageHeading, { color: theme.text }]}>School Overview</Text>
          <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted, marginTop: 4 }]}>
            Here&apos;s what&apos;s happening at your school today. • {todayFormatted}
          </Text>
        </View>

        <View style={styles.headerControls}>
          <View
            style={[
              styles.rangeGroup,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            {(['today', '7d', '30d'] as const).map((r) => (
              <Pressable
                key={r}
                onPress={() => setDateRange(r)}
                style={[
                  styles.rangeBtn,
                  dateRange === r && { backgroundColor: theme.primaryLight },
                ]}
              >
                <Text
                  style={[
                    styles.rangeText,
                    { color: dateRange === r ? theme.primaryDark : theme.textMuted },
                  ]}
                >
                  {r === 'today' ? 'Today' : r === '7d' ? '7D' : '30D'}
                </Text>
              </Pressable>
            ))}
          </View>

          <Button
            title="Refresh"
            variant="outline"
            onPress={handleRefresh}
            loading={overviewQuery.isFetching}
            icon={<RefreshCw size={15} color={theme.text} />}
          />
        </View>
      </View>

      {/* Error State */}
      {overviewQuery.isError ? (
        <Card>
          <Text style={[TYPOGRAPHY.cardHeading, { color: theme.danger }]}>
            Unable to load dashboard data
          </Text>
          <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted, marginVertical: 8 }]}>
            {(overviewQuery.error as Error)?.message || 'Please check your connection and retry.'}
          </Text>
          <Button title="Retry" onPress={handleRefresh} />
        </Card>
      ) : null}

      {/* 2. Welcome Banner */}
      <Card style={[styles.welcomeCard, { borderLeftWidth: 4, borderLeftColor: theme.primary }]}>
        <View style={styles.welcomeRow}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[TYPOGRAPHY.sectionHeading, { color: theme.text }]}>
              {getGreeting()}, {user.fullName}
            </Text>
            <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted }]}>
              Here&apos;s your school&apos;s performance and daily activity overview.
            </Text>
            <View style={styles.badgeRow}>
              <Badge label={user.schoolName || 'School'} tone="primary" />
              <Badge
                label={`Session ${overview?.currentSession || '2026-27'}`}
                tone="teal"
              />
              <Badge
                label={overview?.school?.is_active !== false ? 'Active' : 'Suspended'}
                tone="success"
              />
            </View>
          </View>
          {user.userType === 'SCHOOL_SUPER_ADMIN' ? (
            <Button
              title="School Branding"
              variant="secondary"
              onPress={() => onNavigate('theme')}
              icon={<Palette size={16} color={theme.primaryDark} />}
            />
          ) : null}
        </View>
      </Card>

      {/* 3. Key Performance Indicators (Real PostgreSQL Data) */}
      {overviewQuery.isLoading ? (
        <View style={[styles.kpiGrid, isMobile && styles.colStack]}>
          {[1, 2, 3, 4].map((n) => (
            <Card key={n} style={{ flex: 1, minWidth: 200, gap: 10 }}>
              <Skeleton width="45%" height={14} />
              <Skeleton width="30%" height={26} />
            </Card>
          ))}
        </View>
      ) : (
        <View style={[styles.kpiGrid, isMobile && styles.colStack]}>
          <StatCard
            title="Total Students"
            value={kpis?.totalStudents ?? 0}
            subtitle="Active enrollments"
            tone="primary"
            icon={<GraduationCap size={21} color={theme.primary} />}
          />
          <StatCard
            title="Total Teachers"
            value={kpis?.totalTeachers ?? 0}
            subtitle="Teaching faculty"
            tone="teal"
            icon={<UserCheck size={21} color={theme.teal} />}
          />
          <StatCard
            title="Total Staff"
            value={kpis?.totalStaff ?? 0}
            subtitle="Admin & support staff"
            tone="purple"
            icon={<Users size={21} color={theme.purple} />}
          />
          <StatCard
            title="Active Classes"
            value={kpis?.activeClasses ?? 0}
            subtitle="Configured sections"
            tone="success"
            icon={<Building2 size={21} color={theme.success} />}
          />
          <StatCard
            title="Present Today"
            value={kpis?.presentToday ?? 0}
            subtitle={`${kpis?.markedToday ?? 0} marked today`}
            tone="success"
            icon={<CheckCircle2 size={21} color={theme.success} />}
          />
          <StatCard
            title="Absent Today"
            value={kpis?.absentToday ?? 0}
            subtitle="Marked absent"
            tone="danger"
            icon={<UserX size={21} color={theme.danger} />}
          />
          <StatCard
            title="Attendance %"
            value={
              kpis?.attendancePercentage !== null && kpis?.attendancePercentage !== undefined
                ? `${kpis.attendancePercentage}%`
                : '—'
            }
            subtitle={kpis?.markedToday ? 'Today’s rate' : 'Not marked yet'}
            tone="warning"
            icon={<CalendarCheck size={21} color={theme.warning} />}
          />
          {canViewFees ? (
            <StatCard
              title="Pending Fees"
              value={`₹${(kpis?.pendingFeeCollection ?? 0).toLocaleString('en-IN')}`}
              subtitle="Pending & overdue"
              tone="danger"
              icon={<CreditCard size={21} color={theme.danger} />}
            />
          ) : null}
        </View>
      )}

      {/* 4. Attendance & Student Distribution */}
      <View style={[styles.twoCol, isMobile && styles.colStack]}>
        <Card style={{ flex: 1 }}>
          <View style={styles.cardHeader}>
            <View>
              <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>
                Attendance Overview
              </Text>
              <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                Today&apos;s student attendance breakdown
              </Text>
            </View>
            <Button
              title="View"
              variant="ghost"
              onPress={() => onNavigate('attendance')}
            />
          </View>

          {!att || att.marked === 0 ? (
            <EmptyState
              icon={<CalendarCheck size={24} color={theme.textMuted} />}
              title="No attendance marked today"
              description={`${att?.totalStudents ?? 0} students currently unmarked.`}
              actionLabel="Mark Attendance"
              onAction={() => onNavigate('attendance')}
            />
          ) : (
            <View style={styles.attBody}>
              <View style={styles.attCircleWrap}>
                <View style={[styles.attCircle, { borderColor: theme.success }]}>
                  <Text style={[TYPOGRAPHY.sectionHeading, { color: theme.text }]}>
                    {att.percentage ?? 0}%
                  </Text>
                  <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>Present</Text>
                </View>
              </View>
              <View style={styles.attStats}>
                <Text style={[TYPOGRAPHY.body, { color: theme.success }]}>
                  Present: {att.present}
                </Text>
                <Text style={[TYPOGRAPHY.body, { color: theme.danger }]}>
                  Absent: {att.absent}
                </Text>
                <Text style={[TYPOGRAPHY.body, { color: theme.warning }]}>
                  Late: {att.late}
                </Text>
                <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                  Unmarked: {att.unmarked}
                </Text>
              </View>
            </View>
          )}
        </Card>

        <Card style={{ flex: 1 }}>
          <View style={styles.cardHeader}>
            <View>
              <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>
                Student Distribution
              </Text>
              <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                Class & section population
              </Text>
            </View>
          </View>

          {!distributionQuery.data?.distribution?.length ? (
            <EmptyState
              icon={<GraduationCap size={24} color={theme.textMuted} />}
              title="No students recorded yet"
              description="Add classes and students to see class-wise distribution."
              actionLabel="Go to Students"
              onAction={() => onNavigate('students')}
            />
          ) : (
            <View style={{ gap: 10 }}>
              {distributionQuery.data.distribution.map((row, idx) => (
                <View key={`${row.class_name}-${row.section}-${idx}`} style={styles.distRow}>
                  <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>
                    {row.class_name} ({row.section})
                  </Text>
                  <Badge label={`${row.count} students`} tone="primary" />
                </View>
              ))}
            </View>
          )}
        </Card>
      </View>

      {/* 5. Fee Collection Overview (Permission-gated) */}
      {canViewFees ? (
        <Card>
          <View style={styles.cardHeader}>
            <View>
              <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>
                Fee Collection Overview
              </Text>
              <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                Real-time fee collection & pending dues
              </Text>
            </View>
            <Button
              title="View Accounts"
              variant="outline"
              onPress={() => onNavigate('fees')}
            />
          </View>

          <View style={[styles.kpiGrid, isMobile && styles.colStack]}>
            <StatCard
              title="Today's Collection"
              value={`₹${(feesQuery.data?.summary.today_collection ?? 0).toLocaleString('en-IN')}`}
              tone="success"
              icon={<CreditCard size={19} color={theme.success} />}
            />
            <StatCard
              title="Monthly Collection"
              value={`₹${(feesQuery.data?.summary.monthly_collection ?? 0).toLocaleString('en-IN')}`}
              tone="primary"
              icon={<CreditCard size={19} color={theme.primary} />}
            />
            <StatCard
              title="Pending Fees"
              value={`₹${(feesQuery.data?.summary.pending_fees ?? 0).toLocaleString('en-IN')}`}
              tone="warning"
              icon={<Clock size={19} color={theme.warning} />}
            />
            <StatCard
              title="Overdue Fees"
              value={`₹${(feesQuery.data?.summary.overdue_fees ?? 0).toLocaleString('en-IN')}`}
              tone="danger"
              icon={<CreditCard size={19} color={theme.danger} />}
            />
          </View>
        </Card>
      ) : null}

      {/* 6. Quick Actions */}
      <View style={{ gap: SPACING.sm }}>
        <Text style={[TYPOGRAPHY.sectionHeading, { color: theme.text }]}>Quick Actions</Text>
        <View style={[styles.actionGrid, isMobile && styles.colStack]}>
          {quickActions.map((item) => (
            <Pressable
              key={item.title}
              style={({ pressed }) => [
                styles.actionWrap,
                !isMobile && styles.actionWrapDesktop,
                pressed && { opacity: 0.88 },
              ]}
              onPress={() => onNavigate(item.tab)}
            >
              <Card style={styles.actionCard}>
                <View style={styles.actionTop}>
                  <View style={[styles.actionIcon, { backgroundColor: theme.surfaceMuted }]}>
                    {item.icon}
                  </View>
                  <ArrowRight size={17} color={theme.textMuted} />
                </View>
                <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>{item.title}</Text>
                <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                  {item.desc}
                </Text>
              </Card>
            </Pressable>
          ))}
        </View>
      </View>

      {/* 7. Activities, Events & Pending Approvals */}
      <View style={[styles.twoCol, isMobile && styles.colStack]}>
        <Card style={{ flex: 1 }}>
          <View style={styles.cardHeader}>
            <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>
              Today&apos;s Activities
            </Text>
            <Activity size={18} color={theme.textMuted} />
          </View>
          {!activitiesQuery.data?.activities?.length ? (
            <EmptyState
              icon={<Activity size={22} color={theme.textMuted} />}
              title="No activities logged yet"
              description="School activities will appear here as staff & students interact."
            />
          ) : (
            <View style={{ gap: 12 }}>
              {activitiesQuery.data.activities.map((act) => (
                <View key={act.id} style={styles.listRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>{act.title}</Text>
                    {act.description ? (
                      <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                        {act.description}
                      </Text>
                    ) : null}
                  </View>
                  <Badge label={act.department} tone="neutral" />
                </View>
              ))}
            </View>
          )}
        </Card>

        <Card style={{ flex: 1 }}>
          <View style={styles.cardHeader}>
            <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>
              Upcoming Events &amp; Notices
            </Text>
            <Megaphone size={18} color={theme.textMuted} />
          </View>
          {!eventsQuery.data?.events?.length ? (
            <EmptyState
              icon={<Calendar size={22} color={theme.textMuted} />}
              title="No upcoming events"
              description="Publish events, holidays, or notices to notify parents and staff."
            />
          ) : (
            <View style={{ gap: 12 }}>
              {eventsQuery.data.events.map((ev) => (
                <View key={ev.id} style={styles.listRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>{ev.title}</Text>
                    <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                      {new Date(ev.event_date).toLocaleDateString('en-IN')}
                    </Text>
                  </View>
                  <Badge label={ev.category} tone="purple" />
                </View>
              ))}
            </View>
          )}
        </Card>
      </View>

      {/* 8. Pending Approvals */}
      <Card>
        <View style={styles.cardHeader}>
          <View>
            <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>Pending Approvals</Text>
            <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
              Student &amp; staff leave requests awaiting review
            </Text>
          </View>
          <Badge
            label={`${approvalsQuery.data?.counts.total ?? 0} Pending`}
            tone={approvalsQuery.data?.counts.total ? 'warning' : 'neutral'}
          />
        </View>

        {!approvalsQuery.data?.approvals?.length ? (
          <EmptyState
            icon={<Bell size={22} color={theme.textMuted} />}
            title="All caught up!"
            description="There are no pending leave or admission approvals right now."
          />
        ) : (
          <View style={{ gap: 10 }}>
            {approvalsQuery.data.approvals.map((ap) => (
              <View key={ap.id} style={styles.listRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>
                    {ap.applicant_name} ({ap.applicant_type})
                  </Text>
                  {ap.reason ? (
                    <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                      {ap.reason}
                    </Text>
                  ) : null}
                </View>
                <Badge label={ap.priority} tone="warning" />
              </View>
            ))}
          </View>
        )}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: SPACING.xl },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  headerControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flexWrap: 'wrap',
  },
  rangeGroup: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: 3,
  },
  rangeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
  },
  rangeText: { fontFamily: FONT_FAMILY.semiBold, fontSize: 12 },
  welcomeCard: {},
  welcomeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  twoCol: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  colStack: {
    flexDirection: 'column',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
    gap: SPACING.sm,
  },
  attBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.lg,
  },
  attCircleWrap: { alignItems: 'center', justifyContent: 'center' },
  attCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attStats: { flex: 1, gap: 6 },
  distRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  actionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  actionWrap: { width: '100%' },
  actionWrapDesktop: { width: '32%', minWidth: 230 },
  actionCard: { gap: 8 },
  actionTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  actionIcon: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingVertical: 4,
  },
});
