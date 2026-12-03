import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { FONT_FAMILY, RADIUS } from '../../theme/tokens';

export type BadgeTone = 'primary' | 'success' | 'warning' | 'danger' | 'purple' | 'teal' | 'neutral';

interface BadgeProps {
  label: string;
  tone?: BadgeTone;
}

export function Badge({ label, tone = 'primary' }: BadgeProps) {
  const { theme } = useTheme();

  const palette: Record<BadgeTone, { bg: string; fg: string }> = {
    primary: { bg: theme.primaryLight, fg: theme.primaryDark },
    success: { bg: theme.successLight, fg: theme.success },
    warning: { bg: theme.warningLight, fg: theme.warning },
    danger: { bg: theme.dangerLight, fg: theme.danger },
    purple: { bg: theme.purpleLight, fg: theme.purple },
    teal: { bg: theme.tealLight, fg: theme.teal },
    neutral: { bg: theme.surfaceMuted, fg: theme.textMuted },
  };

  return (
    <View style={[styles.badge, { backgroundColor: palette[tone].bg }]}>
      <Text style={[styles.text, { color: palette[tone].fg }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    alignSelf: 'flex-start',
  },
  text: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 12,
    lineHeight: 16,
  },
});
