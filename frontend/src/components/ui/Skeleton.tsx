import React from 'react';
import { DimensionValue, StyleSheet, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { RADIUS } from '../../theme/tokens';

interface SkeletonProps {
  width?: DimensionValue;
  height?: number;
  borderRadius?: number;
}

export function Skeleton({
  width = '100%',
  height = 16,
  borderRadius = RADIUS.sm,
}: SkeletonProps) {
  const { theme } = useTheme();
  return (
    <View
      style={[
        styles.base,
        {
          width,
          height,
          borderRadius,
          backgroundColor: theme.border,
        },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  base: {
    opacity: 0.55,
  },
});
