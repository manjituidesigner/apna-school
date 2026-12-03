import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../services/api';
import { PermissionItem, SchoolRole } from '../types/auth';

export function RolesScreen() {
  const { token } = useAuth();
  const [roles, setRoles] = useState<SchoolRole[]>([]);
  const [permissions, setPermissions] = useState<PermissionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [roleName, setRoleName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedPerms, setSelectedPerms] = useState<string[]>([]);

  const loadRoles = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{
        roles: SchoolRole[];
        availablePermissions: PermissionItem[];
      }>('/roles', {}, token);
      setRoles(res.roles);
      setPermissions(res.availablePermissions);
    } catch (err: any) {
      setError(err?.message || 'Failed to load roles');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadRoles();
  }, [loadRoles]);

  function togglePermission(key: string) {
    setSelectedPerms((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  }

  async function handleCreateRole() {
    if (!roleName.trim()) {
      setError('Role name is required (e.g. Teacher, Library, Accountant)');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiRequest(
        '/roles',
        {
          method: 'POST',
          body: JSON.stringify({
            name: roleName.trim(),
            description: description.trim() || undefined,
            permissions: selectedPerms,
          }),
        },
        token
      );
      setRoleName('');
      setDescription('');
      setSelectedPerms([]);
      await loadRoles();
    } catch (err: any) {
      setError(err?.message || 'Could not create role');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.pageTitle}>Custom School Roles</Text>
      <Text style={styles.pageSubtitle}>
        Create roles like Admin, Teacher, Library, or Accountant and pick their permissions.
      </Text>

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Create New Role</Text>
        <TextInput
          style={styles.input}
          placeholder="Role Name (e.g. Librarian, Hostel Warden)"
          placeholderTextColor={COLORS.textMuted}
          value={roleName}
          onChangeText={setRoleName}
        />
        <TextInput
          style={styles.input}
          placeholder="Short description (optional)"
          placeholderTextColor={COLORS.textMuted}
          value={description}
          onChangeText={setDescription}
        />

        <Text style={styles.permHeader}>Select Permissions</Text>
        <View style={styles.permGrid}>
          {permissions.map((perm) => {
            const active = selectedPerms.includes(perm.key);
            return (
              <Pressable
                key={perm.key}
                style={[styles.permChip, active && styles.permChipActive]}
                onPress={() => togglePermission(perm.key)}
              >
                <Text style={[styles.permChipText, active && styles.permChipTextActive]}>
                  {active ? '✓ ' : ''}
                  {perm.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable style={styles.primaryBtn} onPress={handleCreateRole} disabled={saving}>
          {saving ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.primaryBtnText}>Create Role</Text>
          )}
        </Pressable>
      </View>

      <Text style={styles.listHeader}>Existing School Roles ({roles.length})</Text>
      {loading ? (
        <ActivityIndicator color={COLORS.primary} style={{ marginTop: 20 }} />
      ) : (
        roles.map((role) => (
          <View key={role.id} style={styles.roleItem}>
            <View style={styles.roleTop}>
              <Text style={styles.roleName}>{role.name}</Text>
              <Text style={styles.userCount}>{role.user_count ?? 0} users</Text>
            </View>
            {role.description ? <Text style={styles.roleDesc}>{role.description}</Text> : null}
            <View style={styles.badgeRow}>
              {(role.permissions || []).map((p) => (
                <View key={p} style={styles.smallBadge}>
                  <Text style={styles.smallBadgeText}>{p}</Text>
                </View>
              ))}
            </View>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: SPACING.md, paddingBottom: 32 },
  pageTitle: { fontSize: 22, fontWeight: '800', color: COLORS.text },
  pageSubtitle: { fontSize: 13, color: COLORS.textMuted, marginTop: 4, marginBottom: SPACING.md },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.lg,
  },
  cardTitle: { fontSize: 16, fontWeight: '700', color: COLORS.text, marginBottom: SPACING.sm },
  input: {
    height: 46,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    fontSize: 14,
    color: COLORS.text,
    backgroundColor: COLORS.background,
    marginBottom: SPACING.sm,
  },
  permHeader: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
    marginTop: 4,
    marginBottom: 8,
  },
  permGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  permChip: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
    borderRadius: RADIUS.full,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  permChipActive: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primary,
  },
  permChipText: { fontSize: 12, fontWeight: '600', color: COLORS.textMuted },
  permChipTextActive: { color: COLORS.primaryDark },
  primaryBtn: {
    height: 48,
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: SPACING.md,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  listHeader: { fontSize: 16, fontWeight: '800', color: COLORS.text, marginBottom: SPACING.sm },
  roleItem: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.sm,
  },
  roleTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  roleName: { fontSize: 16, fontWeight: '700', color: COLORS.text },
  userCount: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  roleDesc: { fontSize: 13, color: COLORS.textMuted, marginTop: 4 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  smallBadge: {
    backgroundColor: COLORS.background,
    borderRadius: RADIUS.full,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  smallBadgeText: { fontSize: 11, color: COLORS.textMuted, fontWeight: '600' },
  errorBox: {
    backgroundColor: COLORS.dangerLight,
    padding: SPACING.sm,
    borderRadius: RADIUS.sm,
    marginBottom: SPACING.sm,
  },
  errorText: { color: COLORS.danger, fontSize: 13, fontWeight: '600' },
});
