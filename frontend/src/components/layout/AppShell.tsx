import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Bell,
  Building2,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  Palette,
  Search,
  ShieldCheck,
  LayoutDashboard,
  Users,
} from 'lucide-react-native';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useResponsive } from '../../hooks/useResponsive';
import { FONT_FAMILY, RADIUS, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { Avatar } from '../ui';

export type AppTab = 'home' | 'schools' | 'roles' | 'users' | 'theme';

interface NavItem {
  key: AppTab;
  label: string;
  icon: (color: string, size: number) => React.ReactNode;
  visible: boolean;
}

interface AppShellProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  children: React.ReactNode;
}

export function AppShell({ activeTab, onSelectTab, children }: AppShellProps) {
  const { user, logout, hasPermission } = useAuth();
  const { theme } = useTheme();
  const { isMobile, isDesktop, pagePadding } = useResponsive();
  const [collapsed, setCollapsed] = useState(false);

  if (!user) return null;

  const isSuperAdmin = user.userType === 'SUPER_ADMIN';
  // White-label rule: Show School Name for school users; Apna-School only for Platform Super Admin
  const brandTitle = isSuperAdmin ? 'Apna-School' : user.schoolName || 'School Portal';
  const brandCode = isSuperAdmin ? 'PLATFORM' : user.schoolCode || 'TENANT';

  const allNavItems: NavItem[] = [
    {
      key: 'home',
      label: 'Dashboard',
      icon: (color, size) => <LayoutDashboard size={size} color={color} strokeWidth={1.9} />,
      visible: true,
    },
    {
      key: 'schools',
      label: 'Schools',
      icon: (color, size) => <Building2 size={size} color={color} strokeWidth={1.9} />,
      visible: isSuperAdmin,
    },
    {
      key: 'roles',
      label: 'Roles',
      icon: (color, size) => <ShieldCheck size={size} color={color} strokeWidth={1.9} />,
      visible: !isSuperAdmin && hasPermission('roles:manage'),
    },
    {
      key: 'users',
      label: 'Users',
      icon: (color, size) => <Users size={size} color={color} strokeWidth={1.9} />,
      visible: hasPermission('users:read'),
    },
    {
      key: 'theme',
      label: 'Branding',
      icon: (color, size) => <Palette size={size} color={color} strokeWidth={1.9} />,
      visible: user.userType === 'SCHOOL_SUPER_ADMIN',
    },
  ];
  const navItems = allNavItems.filter((item) => item.visible);

  const activeItem = navItems.find((n) => n.key === activeTab) || navItems[0];

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: theme.background }]}
      edges={['top', 'left', 'right']}
    >
      <View style={[styles.root, { backgroundColor: theme.background }]}>
        {/* Desktop & Tablet Sidebar */}
        {!isMobile ? (
          <View
            style={[
              styles.sidebar,
              {
                width: collapsed ? 76 : 248,
                backgroundColor: theme.surface,
                borderRightColor: theme.border,
              },
            ]}
          >
            <View style={[styles.sidebarBrand, { borderBottomColor: theme.border }]}>
              <View style={[styles.logoBox, { backgroundColor: theme.primary }]}>
                <Text style={styles.logoLetter}>{brandTitle[0]?.toUpperCase() || 'S'}</Text>
              </View>
              {!collapsed ? (
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={[styles.brandName, { color: theme.text }]}>
                    {brandTitle}
                  </Text>
                  <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                    {brandCode}
                  </Text>
                </View>
              ) : null}
              <Pressable onPress={() => setCollapsed((c) => !c)} style={styles.collapseBtn}>
                {collapsed ? (
                  <ChevronRight size={18} color={theme.textMuted} />
                ) : (
                  <ChevronLeft size={18} color={theme.textMuted} />
                )}
              </Pressable>
            </View>

            <View style={styles.navList}>
              {navItems.map((item) => {
                const active = item.key === activeTab;
                const color = active ? theme.primary : theme.textMuted;
                return (
                  <Pressable
                    key={item.key}
                    onPress={() => onSelectTab(item.key)}
                    style={[
                      styles.sideItem,
                      active && { backgroundColor: theme.primaryLight },
                    ]}
                  >
                    {item.icon(color, 20)}
                    {!collapsed ? (
                      <Text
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
              })}
            </View>

            <View style={[styles.sidebarFooter, { borderTopColor: theme.border }]}>
              <View style={styles.profileRow}>
                <Avatar name={user.fullName} size={36} />
                {!collapsed ? (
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
                <LogOut size={18} color={theme.danger} />
                {!collapsed ? (
                  <Text style={[TYPOGRAPHY.label, { color: theme.danger }]}>Sign Out</Text>
                ) : null}
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* Main Workspace */}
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
              {isMobile ? (
                <View style={[styles.logoBoxSm, { backgroundColor: theme.primary }]}>
                  <Text style={styles.logoLetterSm}>{brandTitle[0]?.toUpperCase() || 'S'}</Text>
                </View>
              ) : (
                <Pressable onPress={() => setCollapsed((c) => !c)} style={styles.menuBtn}>
                  <Menu size={20} color={theme.headerText} />
                </Pressable>
              )}
              <View>
                <Text style={[styles.topbarTitle, { color: theme.headerText }]}>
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
                <View
                  style={[
                    styles.searchPill,
                    { backgroundColor: theme.surfaceMuted, borderColor: theme.border },
                  ]}
                >
                  <Search size={16} color={theme.textMuted} />
                  <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                    Quick search...
                  </Text>
                </View>
              ) : null}
              <Pressable
                style={[styles.iconCircle, { backgroundColor: theme.surfaceMuted }]}
              >
                <Bell size={18} color={theme.textMuted} />
              </Pressable>
              {isMobile ? (
                <Pressable
                  onPress={logout}
                  style={[styles.iconCircle, { backgroundColor: theme.dangerLight }]}
                >
                  <LogOut size={17} color={theme.danger} />
                </Pressable>
              ) : (
                <Avatar name={user.fullName} size={34} />
              )}
            </View>
          </View>

          {/* Content Area */}
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[
              styles.contentContainer,
              { padding: pagePadding },
            ]}
          >
            <View style={styles.maxWidthWrap}>{children}</View>
          </ScrollView>

          {/* Mobile Bottom Navigation */}
          {isMobile && navItems.length > 1 ? (
            <View
              style={[
                styles.bottomNav,
                { backgroundColor: theme.surface, borderTopColor: theme.border },
              ]}
            >
              {navItems.map((item) => {
                const active = item.key === activeTab;
                const color = active ? theme.primary : theme.textMuted;
                return (
                  <Pressable
                    key={item.key}
                    onPress={() => onSelectTab(item.key)}
                    style={styles.bottomItem}
                  >
                    {item.icon(color, 21)}
                    <Text
                      style={[
                        styles.bottomLabel,
                        {
                          color,
                          fontFamily: active ? FONT_FAMILY.semiBold : FONT_FAMILY.medium,
                        },
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  root: { flex: 1, flexDirection: 'row' },
  sidebar: {
    borderRightWidth: 1,
    justifyContent: 'space-between',
  },
  sidebarBrand: {
    height: 68,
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
  logoLetter: {
    fontFamily: FONT_FAMILY.bold,
    color: '#FFFFFF',
    fontSize: 16,
  },
  logoBoxSm: {
    width: 32,
    height: 32,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoLetterSm: {
    fontFamily: FONT_FAMILY.bold,
    color: '#FFFFFF',
    fontSize: 14,
  },
  brandName: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 15,
  },
  collapseBtn: {
    padding: 4,
  },
  navList: {
    flex: 1,
    padding: SPACING.sm,
    gap: 4,
  },
  sideItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: RADIUS.md,
  },
  sideLabel: {
    fontSize: 14,
  },
  sidebarFooter: {
    padding: SPACING.md,
    borderTopWidth: 1,
    gap: SPACING.sm,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  logoutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
  },
  main: {
    flex: 1,
  },
  topbar: {
    height: 64,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topbarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  menuBtn: {
    padding: 6,
  },
  topbarTitle: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 17,
  },
  topbarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  searchPill: {
    height: 38,
    width: 220,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flex: 1,
  },
  contentContainer: {
    flexGrow: 1,
    paddingBottom: 36,
  },
  maxWidthWrap: {
    width: '100%',
    maxWidth: 1200,
    alignSelf: 'center',
  },
  bottomNav: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingVertical: 6,
  },
  bottomItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 4,
  },
  bottomLabel: {
    fontSize: 11,
  },
});
