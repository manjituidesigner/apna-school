import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  BookOpen,
  Building2,
  CalendarCheck,
  GraduationCap,
  Palette,
  ShieldCheck,
  Users,
  ArrowRight,
} from 'lucide-react-native';
import { AppTab } from '../components/layout/AppShell';
import { AccentTone, Badge, Card, StatCard } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { RADIUS, SPACING, TYPOGRAPHY } from '../theme/tokens';

interface Props {
  onNavigate: (tab: AppTab) => void;
}

export function DashboardScreen({ onNavigate }: Props) {
  const { user, hasPermission } = useAuth();
  const { theme } = useTheme();
  const { isMobile } = useResponsive();
  if (!user) return null;

  const isSuperAdmin = user.userType === 'SUPER_ADMIN';
  const isSchoolSuperAdmin = user.userType === 'SCHOOL_SUPER_ADMIN';
  const isParent = user.userType === 'PARENT';

  const allQuickActions: {
    title: string;
    desc: string;
    tab?: AppTab;
    tone: AccentTone;
    icon: React.ReactNode;
    show: boolean;
  }[] = [
    {
      title: 'School Brand Theme',
      desc: 'Customize header, button & font colors',
      tab: 'theme',
      tone: 'purple',
      icon: <Palette size={20} color={theme.purple} strokeWidth={1.9} />,
      show: isSchoolSuperAdmin,
    },
    {
      title: 'Manage Schools',
      desc: 'Onboard schools & School Super Admins',
      tab: 'schools',
      tone: 'primary',
      icon: <Building2 size={20} color={theme.primary} strokeWidth={1.9} />,
      show: isSuperAdmin,
    },
    {
      title: 'Custom Roles',
      desc: 'Create Teacher, Library, Admin & custom roles',
      tab: 'roles',
      tone: 'teal',
      icon: <ShieldCheck size={20} color={theme.teal} strokeWidth={1.9} />,
      show: !isSuperAdmin && hasPermission('roles:manage'),
    },
    {
      title: 'Staff & Parents',
      desc: 'Add staff with custom roles or view parents',
      tab: 'users',
      tone: 'success',
      icon: <Users size={20} color={theme.success} strokeWidth={1.9} />,
      show: hasPermission('users:read'),
    },
    {
      title: 'Attendance & Homework',
      desc: 'Daily class attendance and assignments',
      tone: 'warning',
      icon: <CalendarCheck size={20} color={theme.warning} strokeWidth={1.9} />,
      show: hasPermission('attendance:mark') || hasPermission('homework:manage'),
    },
    {
      title: 'Library Management',
      desc: 'Issue, return & track school books',
      tone: 'purple',
      icon: <BookOpen size={20} color={theme.purple} strokeWidth={1.9} />,
      show: hasPermission('library:manage'),
    },
    {
      title: 'Child Overview',
      desc: 'View attendance, homework & fee status',
      tone: 'primary',
      icon: <GraduationCap size={20} color={theme.primary} strokeWidth={1.9} />,
      show: isParent,
    },
  ];
  const quickActions = allQuickActions.filter((a) => a.show);

  return (
    <View style={styles.page}>
      <View style={styles.headingRow}>
        <View style={{ flex: 1 }}>
          <Text style={[TYPOGRAPHY.pageHeading, { color: theme.text }]}>
            Welcome back, {user.fullName}
          </Text>
          <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted, marginTop: 4 }]}>
            {user.schoolName
              ? `${user.schoolName} (${user.schoolCode})`
              : 'Platform Administration Console'}
          </Text>
        </View>
        <Badge label={user.role.name} tone="primary" />
      </View>

      {/* Responsive Stat Cards */}
      <View style={[styles.statsGrid, isMobile && styles.statsGridMobile]}>
        <StatCard
          title="Account Role"
          value={user.role.name}
          subtitle={user.userType}
          tone="primary"
          icon={<ShieldCheck size={22} color={theme.primary} strokeWidth={1.9} />}
        />
        <StatCard
          title="Tenant Scope"
          value={user.schoolCode || 'GLOBAL'}
          subtitle={user.schoolName || 'All Registered Schools'}
          tone="teal"
          icon={<Building2 size={22} color={theme.teal} strokeWidth={1.9} />}
        />
        <StatCard
          title="Permissions"
          value={user.role.permissions.includes('*') ? 'Full Access' : user.role.permissions.length}
          subtitle="Active capabilities"
          tone="success"
          icon={<Users size={22} color={theme.success} strokeWidth={1.9} />}
        />
      </View>

      <Text style={[TYPOGRAPHY.sectionHeading, { color: theme.text }]}>Quick Actions</Text>
      <View style={[styles.actionGrid, isMobile && styles.actionGridMobile]}>
        {quickActions.map((item) => (
          <Pressable
            key={item.title}
            style={({ pressed }) => [
              styles.actionWrap,
              !isMobile && styles.actionWrapDesktop,
              pressed && { opacity: 0.88 },
            ]}
            onPress={() => {
              if (item.tab) onNavigate(item.tab);
            }}
          >
            <Card style={styles.actionCard}>
              <View style={styles.actionTop}>
                <View style={[styles.actionIcon, { backgroundColor: theme.surfaceMuted }]}>
                  {item.icon}
                </View>
                {item.tab ? <ArrowRight size={18} color={theme.textMuted} /> : null}
              </View>
              <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>{item.title}</Text>
              <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted }]}>{item.desc}</Text>
            </Card>
          </Pressable>
        ))}
      </View>

      <Card>
        <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text, marginBottom: SPACING.sm }]}>
          Active Role Permissions
        </Text>
        <View style={styles.permWrap}>
          {(user.role.permissions || []).map((perm) => (
            <Badge
              key={perm}
              label={perm === '*' ? 'Full Access (*)' : perm}
              tone={perm === '*' ? 'success' : 'neutral'}
            />
          ))}
        </View>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    gap: SPACING.xl,
  },
  headingRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.md,
    flexWrap: 'wrap',
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  statsGridMobile: {
    flexDirection: 'column',
  },
  actionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  actionGridMobile: {
    flexDirection: 'column',
  },
  actionWrap: {
    width: '100%',
  },
  actionWrapDesktop: {
    width: '48.5%',
    minWidth: 260,
  },
  actionCard: {
    gap: 8,
  },
  actionTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  actionIcon: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
});
