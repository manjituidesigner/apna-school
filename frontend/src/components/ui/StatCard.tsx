import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { RADIUS, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { Card } from './Card';

export type AccentTone = 'primary' | 'success' | 'warning' | 'danger' | 'purple' | 'teal';

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: React.ReactNode;
  tone?: AccentTone;
}

export function StatCard({ title, value, subtitle, icon, tone = 'primary' }: StatCardProps) {
  const { theme } = useTheme();

  const bgMap: Record<AccentTone, string> = {
    primary: theme.primaryLight,
    success: theme.successLight,
    warning: theme.warningLight,
    danger: theme.dangerLight,
    purple: theme.purpleLight,
    teal: theme.tealLight,
  };

  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <View style={[styles.iconBox, { backgroundColor: bgMap[tone] }]}>{icon}</View>
        <View style={styles.content}>
          <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>{title}</Text>
          <Text style={[TYPOGRAPHY.sectionHeading, { color: theme.text }]}>{value}</Text>
          {subtitle ? (
            <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>{subtitle}</Text>
          ) : null}
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    minWidth: 160,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
    gap: 2,
  },
});
