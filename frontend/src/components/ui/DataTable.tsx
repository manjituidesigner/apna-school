import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { useResponsive } from '../../hooks/useResponsive';
import { FONT_FAMILY, RADIUS, SHADOWS, SPACING, TYPOGRAPHY } from '../../theme/tokens';

export interface TableColumn<T> {
  key: string;
  label: string;
  flex?: number;
  render: (row: T) => React.ReactNode;
}

interface DataTableProps<T> {
  data: T[];
  columns: TableColumn<T>[];
  keyExtractor: (row: T) => string;
  mobileTitle: (row: T) => string;
  mobileSubtitle?: (row: T) => string;
  mobileBadge?: (row: T) => React.ReactNode;
}

export function DataTable<T>({
  data,
  columns,
  keyExtractor,
  mobileTitle,
  mobileSubtitle,
  mobileBadge,
}: DataTableProps<T>) {
  const { theme } = useTheme();
  const { isMobile } = useResponsive();

  if (isMobile) {
    return (
      <View style={styles.mobileList}>
        {data.map((row) => (
          <View
            key={keyExtractor(row)}
            style={[
              styles.mobileCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
              SHADOWS.card,
            ]}
          >
            <View style={styles.mobileTop}>
              <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text, flex: 1 }]}>
                {mobileTitle(row)}
              </Text>
              {mobileBadge ? mobileBadge(row) : null}
            </View>
            {mobileSubtitle ? (
              <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                {mobileSubtitle(row)}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
    );
  }

  return (
    <View
      style={[
        styles.table,
        { backgroundColor: theme.surface, borderColor: theme.border },
        SHADOWS.card,
      ]}
    >
      <View
        style={[
          styles.headerRow,
          { backgroundColor: theme.surfaceMuted, borderBottomColor: theme.border },
        ]}
      >
        {columns.map((col) => (
          <View key={col.key} style={[styles.cell, { flex: col.flex ?? 1 }]}>
            <Text style={[styles.headerText, { color: theme.textMuted }]}>{col.label}</Text>
          </View>
        ))}
      </View>

      {data.map((row, idx) => (
        <View
          key={keyExtractor(row)}
          style={[
            styles.dataRow,
            idx < data.length - 1 && { borderBottomWidth: 1, borderBottomColor: theme.border },
          ]}
        >
          {columns.map((col) => (
            <View key={col.key} style={[styles.cell, { flex: col.flex ?? 1 }]}>
              {col.render(row)}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  mobileList: {
    gap: SPACING.sm,
  },
  mobileCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: SPACING.md,
    gap: 6,
  },
  mobileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  table: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  headerRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: SPACING.md,
  },
  headerText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  dataRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: SPACING.md,
  },
  cell: {
    paddingRight: 8,
  },
});
