import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { FONT_FAMILY, RADIUS } from '../../theme/tokens';

interface AvatarProps {
  name: string;
  size?: number;
}

export function Avatar({ name, size = 38 }: AvatarProps) {
  const { theme } = useTheme();
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <View
      style={[
        styles.circle,
        {
          width: size,
          height: size,
          borderRadius: RADIUS.full,
          backgroundColor: theme.primaryLight,
        },
      ]}
    >
      <Text
        style={[
          styles.initials,
          { color: theme.primaryDark, fontSize: Math.max(12, Math.round(size * 0.38)) },
        ]}
      >
        {initials || 'U'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    fontFamily: FONT_FAMILY.bold,
  },
});
