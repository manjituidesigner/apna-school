import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Award,
  Bell,
  BookOpen,
  Building2,
  Bus,
  Calendar,
  CalendarCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  CreditCard,
  FileBarChart,
  GraduationCap,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquareWarning,
  Palette,
  Search,
  Settings,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  Utensils,
  X,
} from 'lucide-react-native';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useResponsive } from '../../hooks/useResponsive';
import { FONT_FAMILY, RADIUS, SHADOWS, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { Avatar } from '../ui';

export type AppTab =
  | 'home'
  | 'workspace'
  | 'schools'
  | 'sessions'
  | 'classes'
  | 'subjects'
  | 'departments'
  | 'employees'
  | 'designations'
  | 'calendar'
  | 'roles'
  | 'users'
  | 'theme'
  | 'admissions'
  | 'students'
  | 'parents'
  | 'attendance'
  | 'academics'
  | 'timetable'
  | 'homework'
  | 'exams'
  | 'fees'
  | 'hr'
  | 'library'
  | 'transport'
  | 'canteen'
  | 'complaints'
  | 'leaves'
  | 'events'
  | 'notifications'
  | 'reports'
  | 'setup';

interface NavItem {
  key: AppTab;
  label: string;
  icon: (color: string, size: number) => React.ReactNode;
  visible: boolean;
}

interface NavGroup {
  id: string;
  title: string;
  items: NavItem[];
}

interface AppShellProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  sessionName?: string;
  children: React.ReactNode;
}

export function AppShell({
  activeTab,
  onSelectTab,
  sessionName = '2026-27',
  children,
}: AppShellProps) {
  const { user, logout, hasPermission } = useAuth();
  const { theme } = useTheme();
  const { isMobile, isDesktop, pagePadding } = useResponsive();
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    overview: true,
    academics: true,
    operations: true,
    admin: true,
  });

  if (!user) return null;

  const isSuperAdmin = user.userType === 'SUPER_ADMIN';
  const isSchoolAdmin = user.userType === 'SCHOOL_SUPER_ADMIN';
  const brandTitle = isSuperAdmin ? 'Apna-School' : user.schoolName || 'School Portal';
  const roleSubtitle = isSuperAdmin
    ? 'Platform Owner'
    : isSchoolAdmin
    ? 'School Admin'
    : user.role.name;

  const allGroups: NavGroup[] = [
    {
      id: 'overview',
      title: 'Overview',
      items: [
        {
          key: 'home',
          label: 'Dashboard',
          icon: (c, s) => <LayoutDashboard size={s} color={c} strokeWidth={1.9} />,
          visible: true,
        },
        {
          key: 'workspace',
          label: 'My Workspace',
          icon: (c, s) => <UserCheck size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin,
        },
        {
          key: 'schools',
          label: 'Schools Directory',
          icon: (c, s) => <Building2 size={s} color={c} strokeWidth={1.9} />,
          visible: isSuperAdmin,
        },
        {
          key: 'setup',
          label: 'School Setup',
          icon: (c, s) => <Settings size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && (isSchoolAdmin || hasPermission('roles:manage')),
        },
        {
          key: 'sessions',
          label: 'Academic Sessions',
          icon: (c, s) => <Calendar size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && (isSchoolAdmin || hasPermission('roles:manage')),
        },
        {
          key: 'departments',
          label: 'Departments',
          icon: (c, s) => <Building2 size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && (isSchoolAdmin || hasPermission('roles:manage')),
        },
        {
          key: 'designations',
          label: 'Designations',
          icon: (c, s) => <Award size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && (isSchoolAdmin || hasPermission('roles:manage')),
        },
        {
          key: 'calendar',
          label: 'School Calendar',
          icon: (c, s) => <Calendar size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin,
        },
        {
          key: 'classes',
          label: 'Classes & Sections',
          icon: (c, s) => <BookOpen size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && (isSchoolAdmin || hasPermission('students:read')),
        },
        {
          key: 'subjects',
          label: 'Subjects',
          icon: (c, s) => <ClipboardList size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && (isSchoolAdmin || hasPermission('students:read')),
        },
      ],
    },
    {
      id: 'academics',
      title: 'Academics & People',
      items: [
        {
          key: 'admissions',
          label: 'Admissions',
          icon: (c, s) => <UserPlus size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && (isSchoolAdmin || hasPermission('admissions.view')),
        },
        {
          key: 'students',
          label: 'Students',
          icon: (c, s) => <GraduationCap size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && (isSchoolAdmin || hasPermission('students:read') || hasPermission('students.view')),
        },
        {
          key: 'parents',
          label: 'Parents & Guardians',
          icon: (c, s) => <Users size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && (isSchoolAdmin || hasPermission('users:read') || hasPermission('guardians.view')),
        },
        {
          key: 'employees',
          label: 'Employees & Staff',
          icon: (c, s) => <UserCheck size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && (isSchoolAdmin || hasPermission('users:read')),
        },
        {
          key: 'users',
          label: 'Portal Accounts',
          icon: (c, s) => <Users size={s} color={c} strokeWidth={1.9} />,
          visible: hasPermission('users:read'),
        },
        {
          key: 'attendance',
          label: 'Attendance',
          icon: (c, s) => <CalendarCheck size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && (isSchoolAdmin || hasPermission('attendance:mark') || hasPermission('attendance.view')),
        },
        {
          key: 'academics',
          label: 'Academics',
          icon: (c, s) => <BookOpen size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && (isSchoolAdmin || hasPermission('homework:manage')),
        },
        {
          key: 'timetable',
          label: 'Timetable',
          icon: (c, s) => <Calendar size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && (isSchoolAdmin || hasPermission('students:read') || hasPermission('timetable.view')),
        },
        {
          key: 'homework',
          label: 'Homework & Classwork',
          icon: (c, s) => <ClipboardList size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && (isSchoolAdmin || hasPermission('homework:manage') || hasPermission('assignments.view')),
        },
        {
          key: 'exams',
          label: 'Examinations',
          icon: (c, s) => <Award size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && (isSchoolAdmin || hasPermission('students:read') || hasPermission('examinations.view')),
        },
      ],
    },
    {
      id: 'operations',
      title: 'Operations & Finance',
      items: [
        {
          key: 'fees',
          label: 'Fees & Accounts',
          icon: (c, s) => <CreditCard size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && (isSchoolAdmin || hasPermission('fees:read') || hasPermission('fees.dashboard.view')),
        },
        {
          key: 'library',
          label: 'Library',
          icon: (c, s) => <BookOpen size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && (isSchoolAdmin || hasPermission('library:manage') || hasPermission('library.dashboard.view')),
        },
        {
          key: 'transport',
          label: 'Transport',
          icon: (c, s) => <Bus size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && (isSchoolAdmin || hasPermission('transport.dashboard.view')),
        },
        {
          key: 'canteen',
          label: 'Canteen',
          icon: (c, s) => <Utensils size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && (isSchoolAdmin || hasPermission('canteen.dashboard.view')),
        },
        {
          key: 'leaves',
          label: 'Leave Management',
          icon: (c, s) => <CalendarCheck size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && (isSchoolAdmin || hasPermission('hr.leave.view')),
        },
        {
          key: 'hr',
          label: 'HR & Payroll',
          icon: (c, s) => <UserCheck size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && (isSchoolAdmin || hasPermission('hr.dashboard.view') || hasPermission('hr.payroll.view')),
        },
        {
          key: 'events',
          label: 'News & Events',
          icon: (c, s) => <Megaphone size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && isSchoolAdmin,
        },
        {
          key: 'complaints',
          label: 'Complaints',
          icon: (c, s) => <MessageSquareWarning size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && (isSchoolAdmin || hasPermission('complaint.view')),
        },
        {
          key: 'notifications',
          label: 'Notifications',
          icon: (c, s) => <Bell size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && (isSchoolAdmin || hasPermission('notifications.view')),
        },
        {
          key: 'reports',
          label: 'Reports',
          icon: (c, s) => <FileBarChart size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && isSchoolAdmin,
        },
      ],
    },
    {
      id: 'admin',
      title: 'Access & Branding',
      items: [
        {
          key: 'roles',
          label: 'Custom Roles',
          icon: (c, s) => <ShieldCheck size={s} color={c} strokeWidth={1.9} />,
          visible: !isSuperAdmin && hasPermission('roles:manage'),
        },
        {
          key: 'theme',
          label: 'Brand & Theme',
          icon: (c, s) => <Palette size={s} color={c} strokeWidth={1.9} />,
          visible: isSchoolAdmin,
        },
      ],
    },
  ];

  const groups = allGroups
    .map((g) => ({ ...g, items: g.items.filter((i) => i.visible) }))
    .filter((g) => g.items.length > 0);

  const flatItems = groups.flatMap((g) => g.items);
  const activeItem = flatItems.find((i) => i.key === activeTab) || flatItems[0];

  function toggleGroup(id: string) {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function handleNavPress(key: AppTab) {
    onSelectTab(key);
    setDrawerOpen(false);
  }

  const renderSidebarContent = (isDrawerMode: boolean) => (
    <View style={styles.sidebarInner}>
      <View style={[styles.sidebarBrand, { borderBottomColor: theme.border }]}>
        <View style={[styles.logoBox, { backgroundColor: theme.primary }]}>
          <Text style={styles.logoLetter}>{brandTitle[0]?.toUpperCase() || 'S'}</Text>
        </View>
        {!collapsed || isDrawerMode ? (
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={[styles.brandName, { color: theme.text }]}>
              {brandTitle}
            </Text>
            <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
              {roleSubtitle}
            </Text>
          </View>
        ) : null}
        {isDrawerMode ? (
          <Pressable onPress={() => setDrawerOpen(false)} style={styles.collapseBtn}>
            <X size={20} color={theme.textMuted} />
          </Pressable>
        ) : (
          <Pressable onPress={() => setCollapsed((c) => !c)} style={styles.collapseBtn}>
            {collapsed ? (
              <ChevronRight size={18} color={theme.textMuted} />
            ) : (
              <ChevronLeft size={18} color={theme.textMuted} />
            )}
          </Pressable>
        )}
      </View>

      <ScrollView style={styles.navScroll} contentContainerStyle={styles.navList}>
        {groups.map((group) => {
          const isOpen = openGroups[group.id] !== false;
          return (
            <View key={group.id} style={styles.groupBlock}>
              {!collapsed || isDrawerMode ? (
                <Pressable
                  onPress={() => toggleGroup(group.id)}
                  style={styles.groupHeader}
                >
                  <Text style={[styles.groupTitle, { color: theme.textMuted }]}>
                    {group.title}
                  </Text>
                  <ChevronDown
                    size={14}
                    color={theme.textMuted}
                    style={!isOpen ? { transform: [{ rotate: '-90deg' }] } : undefined}
                  />
                </Pressable>
              ) : null}

              {isOpen || (collapsed && !isDrawerMode)
                ? group.items.map((item) => {
                    const active = item.key === activeTab;
                    const color = active ? theme.primary : theme.textMuted;
                    return (
                      <Pressable
                        key={item.key}
                        onPress={() => handleNavPress(item.key)}
                        style={[
                          styles.sideItem,
                          active && { backgroundColor: theme.primaryLight },
                        ]}
                      >
                        {item.icon(color, 19)}
                        {!collapsed || isDrawerMode ? (
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.sideLabel,
                              {
                                color: active ? theme.primaryDark : theme.text,
                                fontFamily: active ? FONT_FAMILY.semiBold : FONT_FAMILY.medium,
                              },
                            ]}
                          >
                            {item.label}
                          </Text>
                        ) : null}
                      </Pressable>
                    );
                  })
                : null}
            </View>
          );
        })}
      </ScrollView>

      <View style={[styles.sidebarFooter, { borderTopColor: theme.border }]}>
        <View style={styles.profileRow}>
          <Avatar name={user.fullName} size={34} />
          {!collapsed || isDrawerMode ? (
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={[TYPOGRAPHY.label, { color: theme.text }]}>
                {user.fullName}
              </Text>
              <Text numberOfLines={1} style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                {user.role.name}
              </Text>
            </View>
          ) : null}
        </View>
        <Pressable onPress={logout} style={styles.logoutRow}>
          <LogOut size={17} color={theme.danger} />
          {!collapsed || isDrawerMode ? (
            <Text style={[TYPOGRAPHY.label, { color: theme.danger }]}>Sign Out</Text>
          ) : null}
        </Pressable>
      </View>
    </View>
  );

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: theme.background }]}
      edges={['top', 'left', 'right']}
    >
      <View style={[styles.root, { backgroundColor: theme.background }]}>
        {!isMobile ? (
          <View
            style={[
              styles.sidebar,
              {
                width: collapsed ? 76 : 256,
                backgroundColor: theme.surface,
                borderRightColor: theme.border,
              },
            ]}
          >
            {renderSidebarContent(false)}
          </View>
        ) : null}

        <View style={styles.main}>
          {/* Topbar */}
          <View
            style={[
              styles.topbar,
              {
                backgroundColor: theme.headerBg,
                borderBottomColor: theme.border,
                paddingHorizontal: pagePadding,
              },
            ]}
          >
            <View style={styles.topbarLeft}>
              <Pressable
                onPress={() => (isMobile ? setDrawerOpen(true) : setCollapsed((c) => !c))}
                style={styles.menuBtn}
              >
                <Menu size={20} color={theme.headerText} />
              </Pressable>
              {isMobile ? (
                <View style={[styles.logoBoxSm, { backgroundColor: theme.primary }]}>
                  <Text style={styles.logoLetterSm}>{brandTitle[0]?.toUpperCase() || 'S'}</Text>
                </View>
              ) : null}
              <View>
                <Text numberOfLines={1} style={[styles.topbarTitle, { color: theme.headerText }]}>
                  {isMobile ? brandTitle : activeItem?.label}
                </Text>
                {!isMobile ? (
                  <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                    {brandTitle} / {activeItem?.label}
                  </Text>
                ) : null}
              </View>
            </View>

            <View style={styles.topbarRight}>
              {isDesktop ? (
                <>
                  <View
                    style={[
                      styles.searchPill,
                      { backgroundColor: theme.surfaceMuted, borderColor: theme.border },
                    ]}
                  >
                    <Search size={15} color={theme.textMuted} />
                    <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                      Search students, staff...
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.sessionBadge,
                      { backgroundColor: theme.primaryLight, borderColor: theme.border },
                    ]}
                  >
                    <Calendar size={14} color={theme.primaryDark} />
                    <Text style={[styles.sessionText, { color: theme.primaryDark }]}>
                      {sessionName}
                    </Text>
                  </View>
                </>
              ) : null}
              <Pressable style={[styles.iconCircle, { backgroundColor: theme.surfaceMuted }]}>
                <Bell size={18} color={theme.textMuted} />
              </Pressable>
              {!isMobile ? (
                <Pressable style={[styles.iconCircle, { backgroundColor: theme.surfaceMuted }]}>
                  <HelpCircle size={18} color={theme.textMuted} />
                </Pressable>
              ) : null}
              <Avatar name={user.fullName} size={34} />
            </View>
          </View>

          {/* Content */}
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[styles.contentContainer, { padding: pagePadding }]}
          >
            <View style={styles.maxWidthWrap}>{children}</View>
          </ScrollView>
        </View>
      </View>

      {/* Mobile Drawer */}
      <Modal
        visible={drawerOpen && isMobile}
        transparent
        animationType="fade"
        onRequestClose={() => setDrawerOpen(false)}
      >
        <View style={styles.drawerBackdrop}>
          <View
            style={[
              styles.drawerPanel,
              { backgroundColor: theme.surface, borderRightColor: theme.border },
              SHADOWS.elevated,
            ]}
          >
            {renderSidebarContent(true)}
          </View>
          <Pressable style={styles.drawerDismiss} onPress={() => setDrawerOpen(false)} />
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  root: { flex: 1, flexDirection: 'row' },
  sidebar: { borderRightWidth: 1 },
  sidebarInner: { flex: 1, justifyContent: 'space-between' },
  sidebarBrand: {
    height: 66,
    paddingHorizontal: SPACING.md,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  logoBox: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoLetter: { fontFamily: FONT_FAMILY.bold, color: '#FFFFFF', fontSize: 16 },
  logoBoxSm: {
    width: 30,
    height: 30,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoLetterSm: { fontFamily: FONT_FAMILY.bold, color: '#FFFFFF', fontSize: 13 },
  brandName: { fontFamily: FONT_FAMILY.semiBold, fontSize: 15 },
  collapseBtn: { padding: 4 },
  navScroll: { flex: 1 },
  navList: { padding: SPACING.sm, gap: 10 },
  groupBlock: { gap: 3 },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  groupTitle: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  sideItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
  },
  sideLabel: { fontSize: 13.5, flex: 1 },
  sidebarFooter: {
    padding: SPACING.md,
    borderTopWidth: 1,
    gap: SPACING.sm,
  },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  logoutRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  main: { flex: 1 },
  topbar: {
    height: 64,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topbarLeft: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, flex: 1 },
  menuBtn: { padding: 6 },
  topbarTitle: { fontFamily: FONT_FAMILY.semiBold, fontSize: 16 },
  topbarRight: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  searchPill: {
    height: 36,
    width: 210,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
  },
  sessionBadge: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: RADIUS.full,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sessionText: { fontFamily: FONT_FAMILY.semiBold, fontSize: 12 },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: { flex: 1 },
  contentContainer: { flexGrow: 1, paddingBottom: 36 },
  maxWidthWrap: { width: '100%', maxWidth: 1240, alignSelf: 'center' },
  drawerBackdrop: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'rgba(17, 24, 39, 0.45)',
  },
  drawerPanel: { width: 280, height: '100%', borderRightWidth: 1 },
  drawerDismiss: { flex: 1 },
});
