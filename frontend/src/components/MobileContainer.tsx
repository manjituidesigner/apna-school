import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';

interface Props {
  children: React.ReactNode;
}

export function MobileContainer({ children }: Props) {
  const { theme } = useTheme();
  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: theme.background }]}
      edges={['top', 'left', 'right']}
    >
      <View
        style={[
          styles.outer,
          { backgroundColor: Platform.OS === 'web' ? '#E2E8F0' : theme.background },
        ]}
      >
        <View style={[styles.inner, { backgroundColor: theme.background }]}>{children}</View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  outer: {
    flex: 1,
    alignItems: 'center',
  },
  inner: {
    flex: 1,
    width: '100%',
    maxWidth: 480,
    ...(Platform.OS === 'web'
      ? {
          shadowColor: '#000',
          shadowOpacity: 0.08,
          shadowRadius: 16,
        }
      : {}),
  },
});
