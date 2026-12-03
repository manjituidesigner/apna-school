import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Crown,
  Edit3,
  Eye,
  GitBranch,
  LayoutGrid,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react-native';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  ModalDialog,
  Skeleton,
  StatCard,
  useToast,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { apiRequest } from '../services/api';
import { FONT_FAMILY, RADIUS, SPACING, TYPOGRAPHY } from '../theme/tokens';

type DeptCategory = 'ACADEMIC' | 'ADMINISTRATIVE' | 'OPERATIONAL' | 'SUPPORT' | 'OTHER';

interface DepartmentItem {
  id: string;
  parent_department_id: string | null;
  parent_name?: string | null;
  name: string;
  code: string | null;
  category: DeptCategory;
  description: string | null;
  accent_color: string;
  contact_email: string | null;
  contact_phone: string | null;
  office_location: string | null;
  status: string;
  head_name?: string | null;
  employee_count?: number;
}

interface OrgTreeNode extends DepartmentItem {
  children: OrgTreeNode[];
}

interface DeptSummary {
  totalDepartments: number;
  activeDepartments: number;
  totalHeads: number;
  assignedEmployees: number;
  unassignedEmployees: number;
  departmentsWithoutHeads: number;
}

interface DeptDetailResponse {
  department: DepartmentItem;
  heads: { id: string; employee_id: string; full_name: string; role_name: string; is_primary: boolean }[];
  employees: { id: string; employee_id: string; full_name: string; role_name: string; phone: string | null }[];
  responsibilities: { id: string; title: string; description: string | null }[];
}

interface StaffOption {
  id: string;
  full_name: string;
  role_name: string;
}

const CATEGORIES: { key: DeptCategory | ''; label: string }[] = [
  { key: '', label: 'All' },
  { key: 'ACADEMIC', label: 'Academic' },
  { key: 'ADMINISTRATIVE', label: 'Administrative' },
  { key: 'OPERATIONAL', label: 'Operational' },
  { key: 'SUPPORT', label: 'Support' },
  { key: 'OTHER', label: 'Other' },
];

const TEMPLATES: { name: string; code: string; category: DeptCategory }[] = [
  { name: 'School Administration', code: 'ADMIN', category: 'ADMINISTRATIVE' },
  { name: 'Human Resources', code: 'HR', category: 'ADMINISTRATIVE' },
  { name: 'Accounts & Finance', code: 'ACCOUNTS', category: 'ADMINISTRATIVE' },
  { name: 'Academics', code: 'ACAD', category: 'ACADEMIC' },
  { name: 'Library', code: 'LIB', category: 'OPERATIONAL' },
  { name: 'Transportation', code: 'TRANS', category: 'OPERATIONAL' },
  { name: 'Canteen & Food Services', code: 'CANTEEN', category: 'OPERATIONAL' },
];

const ACCENT_COLOURS = ['#2563EB', '#16A34A', '#7C3AED', '#EA580C', '#0EA5E9', '#DB2777'];

export function DepartmentsScreen() {
  const { token, user } = useAuth();
  const { theme } = useTheme();
  const { showToast } = useToast();
  const { isMobile } = useResponsive();
  const queryClient = useQueryClient();

  const [viewMode, setViewMode] = useState<'directory' | 'tree'>('directory');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [saving, setSaving] = useState(false);

  // Create/Edit Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<DepartmentItem | null>(null);
  const [deptName, setDeptName] = useState('');
  const [deptCode, setDeptCode] = useState('');
  const [deptCategory, setDeptCategory] = useState<DeptCategory>('ACADEMIC');
  const [parentId, setParentId] = useState<string>('');
  const [accentColor, setAccentColor] = useState('#2563EB');
  const [officeLocation, setOfficeLocation] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [deptDesc, setDeptDesc] = useState('');

  // Detail Modal
  const [detailId, setDetailId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<
    'overview' | 'employees' | 'head' | 'responsibilities' | 'history'
  >('overview');
  const [staffSearch, setStaffSearch] = useState('');
  const [respTitle, setRespTitle] = useState('');

  const summaryQuery = useQuery({
    queryKey: ['departments-summary', user?.schoolId],
    queryFn: () =>
      apiRequest<{ summary: DeptSummary }>('/school/departments/summary', {}, token),
    enabled: Boolean(token),
  });

  const deptsQuery = useQuery({
    queryKey: ['departments-list', user?.schoolId, search, catFilter],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('q', search.trim());
      if (catFilter) qs.set('category', catFilter);
      return apiRequest<{ departments: DepartmentItem[] }>(
        `/school/departments?${qs.toString()}`,
        {},
        token
      );
    },
    enabled: Boolean(token),
  });

  const treeQuery = useQuery({
    queryKey: ['departments-tree', user?.schoolId],
    queryFn: () =>
      apiRequest<{ tree: OrgTreeNode[] }>('/school/departments/organization-tree', {}, token),
    enabled: Boolean(token && viewMode === 'tree'),
  });

  const detailQuery = useQuery({
    queryKey: ['department-detail', detailId],
    queryFn: () =>
      apiRequest<DeptDetailResponse>(`/school/departments/${detailId}`, {}, token),
    enabled: Boolean(token && detailId),
  });

  const historyQuery = useQuery({
    queryKey: ['department-history', detailId],
    queryFn: () =>
      apiRequest<{ history: { id: string; employee_name: string; assigned_at: string; status: string }[] }>(
        `/school/departments/${detailId}/history`,
        {},
        token
      ),
    enabled: Boolean(token && detailId && detailTab === 'history'),
  });

  const staffQuery = useQuery({
    queryKey: ['available-staff-depts', user?.schoolId],
    queryFn: () => apiRequest<{ teachers: StaffOption[] }>('/school/teachers/available', {}, token),
    enabled: Boolean(token && detailId),
  });

  function openCreate() {
    setEditingDept(null);
    setDeptName('');
    setDeptCode('');
    setDeptCategory('ACADEMIC');
    setParentId('');
    setAccentColor('#2563EB');
    setOfficeLocation('');
    setContactEmail('');
    setContactPhone('');
    setDeptDesc('');
    setFormOpen(true);
  }

  function openEdit(d: DepartmentItem) {
    setEditingDept(d);
    setDeptName(d.name);
    setDeptCode(d.code || '');
    setDeptCategory(d.category);
    setParentId(d.parent_department_id || '');
    setAccentColor(d.accent_color || '#2563EB');
    setOfficeLocation(d.office_location || '');
    setContactEmail(d.contact_email || '');
    setContactPhone(d.contact_phone || '');
    setDeptDesc(d.description || '');
    setFormOpen(true);
  }

  async function handleSaveDept() {
    if (!deptName.trim()) {
      showToast('Department name is required', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: deptName.trim(),
        code: deptCode.trim() || null,
        category: deptCategory,
        parentDepartmentId: parentId || null,
        accentColor,
        officeLocation: officeLocation.trim() || null,
        contactEmail: contactEmail.trim() || null,
        contactPhone: contactPhone.trim() || null,
        description: deptDesc.trim() || null,
      };
      if (editingDept) {
        await apiRequest(
          `/school/departments/${editingDept.id}`,
          { method: 'PUT', body: JSON.stringify(payload) },
          token
        );
        showToast('Department updated!', 'success');
      } else {
        await apiRequest(
          '/school/departments',
          { method: 'POST', body: JSON.stringify(payload) },
          token
        );
        showToast('Department created!', 'success');
      }
      setFormOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['departments-list'] });
      await queryClient.invalidateQueries({ queryKey: ['departments-summary'] });
      await queryClient.invalidateQueries({ queryKey: ['departments-tree'] });
    } catch (err: any) {
      showToast(err?.message || 'Could not save department', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleAssignHead(employeeId: string) {
    if (!detailId) return;
    setSaving(true);
    try {
      await apiRequest(
        `/school/departments/${detailId}/head`,
        { method: 'PUT', body: JSON.stringify({ employeeId }) },
        token
      );
      showToast('Department head assigned!', 'success');
      await queryClient.invalidateQueries({ queryKey: ['department-detail', detailId] });
      await queryClient.invalidateQueries({ queryKey: ['departments-list'] });
      await queryClient.invalidateQueries({ queryKey: ['departments-summary'] });
    } catch (err: any) {
      showToast(err?.message || 'Failed to assign head', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleAddEmployee(employeeId: string) {
    if (!detailId) return;
    setSaving(true);
    try {
      await apiRequest(
        `/school/departments/${detailId}/employees`,
        { method: 'POST', body: JSON.stringify({ employeeId }) },
        token
      );
      showToast('Employee added to department!', 'success');
      await queryClient.invalidateQueries({ queryKey: ['department-detail', detailId] });
      await queryClient.invalidateQueries({ queryKey: ['departments-list'] });
      await queryClient.invalidateQueries({ queryKey: ['departments-summary'] });
    } catch (err: any) {
      showToast(err?.message || 'Failed to add employee', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveEmployee(employeeId: string) {
    if (!detailId) return;
    try {
      await apiRequest(
        `/school/departments/${detailId}/employees/${employeeId}`,
        { method: 'DELETE' },
        token
      );
      showToast('Employee removed from department', 'info');
      await queryClient.invalidateQueries({ queryKey: ['department-detail', detailId] });
      await queryClient.invalidateQueries({ queryKey: ['departments-list'] });
      await queryClient.invalidateQueries({ queryKey: ['departments-summary'] });
    } catch (err: any) {
      showToast(err?.message || 'Failed to remove employee', 'error');
    }
  }

  async function handleAddResponsibility() {
    if (!detailId || !respTitle.trim()) return;
    setSaving(true);
    try {
      await apiRequest(
        `/school/departments/${detailId}/responsibilities`,
        { method: 'POST', body: JSON.stringify({ title: respTitle.trim() }) },
        token
      );
      setRespTitle('');
      await queryClient.invalidateQueries({ queryKey: ['department-detail', detailId] });
      showToast('Responsibility added!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to add responsibility', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteResp(respId: string) {
    if (!detailId) return;
    await apiRequest(
      `/school/departments/${detailId}/responsibilities/${respId}`,
      { method: 'DELETE' },
      token
    );
    await queryClient.invalidateQueries({ queryKey: ['department-detail', detailId] });
  }

  const summary = summaryQuery.data?.summary;
  const departments = deptsQuery.data?.departments || [];
  const filteredStaff = (staffQuery.data?.teachers || []).filter((s) =>
    s.full_name.toLowerCase().includes(staffSearch.trim().toLowerCase())
  );

  function renderTreeNode(node: OrgTreeNode, depth = 0) {
    return (
      <View key={node.id} style={{ marginLeft: depth * 18, gap: 8 }}>
        <Card style={{ borderLeftWidth: 4, borderLeftColor: node.accent_color || theme.primary }}>
          <View style={styles.treeRow}>
            <View style={{ flex: 1 }}>
              <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>{node.name}</Text>
              <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                Head: {node.head_name || 'Unassigned'} • {node.employee_count ?? 0} staff
              </Text>
            </View>
            <Badge label={node.category} tone="primary" />
          </View>
        </Card>
        {node.children.map((child) => renderTreeNode(child, depth + 1))}
      </View>
    );
  }

  return (
    <View style={styles.page}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 220 }}>
          <Text style={[TYPOGRAPHY.pageHeading, { color: theme.text }]}>Departments</Text>
          <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted, marginTop: 4 }]}>
            Organize school departments, assign department heads and manage staff responsibilities.
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Button
            title={viewMode === 'directory' ? 'Org Tree' : 'Directory'}
            variant="outline"
            onPress={() => setViewMode((v) => (v === 'directory' ? 'tree' : 'directory'))}
            icon={
              viewMode === 'directory' ? (
                <GitBranch size={16} color={theme.text} />
              ) : (
                <LayoutGrid size={16} color={theme.text} />
              )
            }
          />
          <Button
            title="Add Department"
            onPress={openCreate}
            icon={<Plus size={16} color={theme.buttonText} />}
          />
        </View>
      </View>

      {/* 6 KPI Cards */}
      <View style={[styles.kpiGrid, isMobile && styles.colStack]}>
        <StatCard
          title="Total Departments"
          value={summary?.totalDepartments ?? 0}
          tone="primary"
          icon={<Building2 size={20} color={theme.primary} />}
        />
        <StatCard
          title="Active"
          value={summary?.activeDepartments ?? 0}
          tone="success"
          icon={<CheckCircle2 size={20} color={theme.success} />}
        />
        <StatCard
          title="Department Heads"
          value={summary?.totalHeads ?? 0}
          tone="purple"
          icon={<Crown size={20} color={theme.purple} />}
        />
        <StatCard
          title="Assigned Staff"
          value={summary?.assignedEmployees ?? 0}
          tone="teal"
          icon={<Users size={20} color={theme.teal} />}
        />
        <StatCard
          title="Unassigned Staff"
          value={summary?.unassignedEmployees ?? 0}
          tone="warning"
          icon={<UserPlus size={20} color={theme.warning} />}
        />
        <StatCard
          title="Without Heads"
          value={summary?.departmentsWithoutHeads ?? 0}
          tone="danger"
          icon={<AlertCircle size={20} color={theme.danger} />}
        />
      </View>

      {viewMode === 'tree' ? (
        treeQuery.isLoading ? (
          <Skeleton width="100%" height={120} />
        ) : !treeQuery.data?.tree?.length ? (
          <EmptyState
            icon={<GitBranch size={26} color={theme.textMuted} />}
            title="No organization hierarchy yet"
            description="Create departments and link parent departments to build your org tree."
            actionLabel="Add Department"
            onAction={openCreate}
          />
        ) : (
          <View style={{ gap: 10 }}>{treeQuery.data.tree.map((n) => renderTreeNode(n))}</View>
        )
      ) : (
        <>
          <Card style={{ gap: SPACING.md }}>
            <Input
              placeholder="Search department name or code..."
              value={search}
              onChangeText={setSearch}
              leftIcon={<Search size={17} color={theme.textMuted} />}
            />
            <View style={styles.chipWrap}>
              {CATEGORIES.map((c) => {
                const active = catFilter === c.key;
                return (
                  <Pressable
                    key={c.label}
                    onPress={() => setCatFilter(c.key)}
                    style={[
                      styles.chip,
                      {
                        borderColor: active ? theme.primary : theme.border,
                        backgroundColor: active ? theme.primaryLight : theme.surfaceMuted,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? theme.primaryDark : theme.textMuted },
                      ]}
                    >
                      {c.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Card>

          {deptsQuery.isLoading ? (
            <Skeleton width="100%" height={120} />
          ) : departments.length === 0 ? (
            <EmptyState
              icon={<Building2 size={26} color={theme.textMuted} />}
              title="No departments created yet"
              description="Create departments like Academics, HR, Accounts, Library, or Transport."
              actionLabel="Add Department"
              onAction={openCreate}
            />
          ) : (
            <View style={[styles.deptGrid, isMobile && styles.colStack]}>
              {departments.map((d) => (
                <Card
                  key={d.id}
                  style={[
                    styles.deptCard,
                    !isMobile && styles.deptCardDesktop,
                    { borderTopWidth: 4, borderTopColor: d.accent_color || theme.primary },
                  ]}
                >
                  <View style={styles.deptTop}>
                    <View style={{ flex: 1 }}>
                      <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>{d.name}</Text>
                      <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                        {d.code || d.category} {d.parent_name ? `• Under ${d.parent_name}` : ''}
                      </Text>
                    </View>
                    <Badge label={d.category} tone="primary" />
                  </View>

                  {d.description ? (
                    <Text numberOfLines={2} style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                      {d.description}
                    </Text>
                  ) : null}

                  <View style={styles.deptMeta}>
                    <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>
                      Head: {d.head_name || 'Unassigned'}
                    </Text>
                    <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                      {d.employee_count ?? 0} employees
                    </Text>
                  </View>

                  <View style={styles.deptActions}>
                    <Button
                      title="Manage"
                      variant="secondary"
                      onPress={() => {
                        setDetailTab('overview');
                        setDetailId(d.id);
                      }}
                      icon={<Eye size={14} color={theme.primaryDark} />}
                    />
                    <Button
                      title="Edit"
                      variant="outline"
                      onPress={() => openEdit(d)}
                      icon={<Edit3 size={14} color={theme.text} />}
                    />
                  </View>
                </Card>
              ))}
            </View>
          )}
        </>
      )}

      {/* Create / Edit Department Modal */}
      <ModalDialog
        visible={formOpen}
        title={editingDept ? 'Edit Department' : 'Create Department'}
        onClose={() => setFormOpen(false)}
        confirmLabel={editingDept ? 'Save Department' : 'Create Department'}
        onConfirm={handleSaveDept}
        loading={saving}
      >
        {!editingDept ? (
          <>
            <Text style={[TYPOGRAPHY.label, { color: theme.textMuted }]}>Quick Templates</Text>
            <View style={styles.chipWrap}>
              {TEMPLATES.map((tpl) => (
                <Pressable
                  key={tpl.code}
                  onPress={() => {
                    setDeptName(tpl.name);
                    setDeptCode(tpl.code);
                    setDeptCategory(tpl.category);
                  }}
                  style={[
                    styles.chip,
                    { backgroundColor: theme.surfaceMuted, borderColor: theme.border },
                  ]}
                >
                  <Text style={[styles.chipText, { color: theme.text }]}>{tpl.name}</Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}

        <Input label="Department Name *" value={deptName} onChangeText={setDeptName} />
        <Input label="Department Code" value={deptCode} onChangeText={setDeptCode} placeholder="ACAD" />

        <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Category</Text>
        <View style={styles.chipWrap}>
          {CATEGORIES.filter((c) => c.key !== '').map((c) => (
            <Pressable
              key={c.key}
              onPress={() => setDeptCategory(c.key as DeptCategory)}
              style={[
                styles.chip,
                {
                  borderColor: deptCategory === c.key ? theme.primary : theme.border,
                  backgroundColor:
                    deptCategory === c.key ? theme.primaryLight : theme.surfaceMuted,
                },
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: deptCategory === c.key ? theme.primaryDark : theme.textMuted },
                ]}
              >
                {c.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {departments.length > 0 ? (
          <>
            <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Parent Department (Optional)</Text>
            <View style={styles.chipWrap}>
              <Pressable
                onPress={() => setParentId('')}
                style={[
                  styles.chip,
                  {
                    borderColor: !parentId ? theme.primary : theme.border,
                    backgroundColor: !parentId ? theme.primaryLight : theme.surfaceMuted,
                  },
                ]}
              >
                <Text style={[styles.chipText, { color: !parentId ? theme.primaryDark : theme.textMuted }]}>
                  Top Level
                </Text>
              </Pressable>
              {departments
                .filter((d) => d.id !== editingDept?.id)
                .map((d) => (
                  <Pressable
                    key={d.id}
                    onPress={() => setParentId(d.id)}
                    style={[
                      styles.chip,
                      {
                        borderColor: parentId === d.id ? theme.primary : theme.border,
                        backgroundColor:
                          parentId === d.id ? theme.primaryLight : theme.surfaceMuted,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: parentId === d.id ? theme.primaryDark : theme.textMuted },
                      ]}
                    >
                      {d.name}
                    </Text>
                  </Pressable>
                ))}
            </View>
          </>
        ) : null}

        <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Accent Colour</Text>
        <View style={styles.chipWrap}>
          {ACCENT_COLOURS.map((col) => (
            <Pressable
              key={col}
              onPress={() => setAccentColor(col)}
              style={[
                styles.colourChoice,
                { backgroundColor: col, borderWidth: accentColor === col ? 3 : 0, borderColor: '#111827' },
              ]}
            />
          ))}
        </View>

        <Input label="Office Location" value={officeLocation} onChangeText={setOfficeLocation} />
        <Input label="Description" value={deptDesc} onChangeText={setDeptDesc} />
      </ModalDialog>

      {/* 5-Tab Department Details Modal */}
      <ModalDialog
        visible={Boolean(detailId)}
        title={detailQuery.data?.department.name || 'Department'}
        subtitle={detailQuery.data?.department.category}
        onClose={() => setDetailId(null)}
      >
        <View style={styles.chipWrap}>
          {(['overview', 'employees', 'head', 'responsibilities', 'history'] as const).map((t) => (
            <Pressable
              key={t}
              onPress={() => setDetailTab(t)}
              style={[
                styles.chip,
                {
                  borderColor: detailTab === t ? theme.primary : theme.border,
                  backgroundColor: detailTab === t ? theme.primaryLight : theme.surfaceMuted,
                },
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: detailTab === t ? theme.primaryDark : theme.textMuted },
                ]}
              >
                {t.toUpperCase()}
              </Text>
            </Pressable>
          ))}
        </View>

        {detailQuery.isLoading ? (
          <Skeleton width="100%" height={80} />
        ) : detailQuery.data ? (
          detailTab === 'overview' ? (
            <View style={{ gap: 6 }}>
              <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
                Office: {detailQuery.data.department.office_location || 'Not set'}
              </Text>
              <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
                Head: {detailQuery.data.heads[0]?.full_name || 'Unassigned'}
              </Text>
              <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                {detailQuery.data.department.description || 'No description'}
              </Text>
            </View>
          ) : detailTab === 'employees' ? (
            <View style={{ gap: 10 }}>
              {detailQuery.data.employees.map((emp) => (
                <View key={emp.id} style={styles.allocRow}>
                  <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>
                    {emp.full_name} ({emp.role_name})
                  </Text>
                  <Pressable onPress={() => handleRemoveEmployee(emp.employee_id)}>
                    <Trash2 size={15} color={theme.danger} />
                  </Pressable>
                </View>
              ))}
              <Input
                placeholder="Search staff to add..."
                value={staffSearch}
                onChangeText={setStaffSearch}
              />
              {filteredStaff.slice(0, 4).map((s) => (
                <Pressable
                  key={s.id}
                  onPress={() => handleAddEmployee(s.id)}
                  style={[
                    styles.staffPick,
                    { borderColor: theme.border, backgroundColor: theme.surfaceMuted },
                  ]}
                >
                  <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>
                    {s.full_name} ({s.role_name})
                  </Text>
                  <UserPlus size={16} color={theme.primary} />
                </Pressable>
              ))}
            </View>
          ) : detailTab === 'head' ? (
            <View style={{ gap: 10 }}>
              <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
                Current Head: {detailQuery.data.heads[0]?.full_name || 'None assigned'}
              </Text>
              <Input
                placeholder="Search employee to assign as Head..."
                value={staffSearch}
                onChangeText={setStaffSearch}
              />
              {filteredStaff.slice(0, 5).map((s) => (
                <Pressable
                  key={s.id}
                  onPress={() => handleAssignHead(s.id)}
                  style={[
                    styles.staffPick,
                    { borderColor: theme.border, backgroundColor: theme.surfaceMuted },
                  ]}
                >
                  <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>
                    {s.full_name} ({s.role_name})
                  </Text>
                  <UserCheck size={16} color={theme.success} />
                </Pressable>
              ))}
            </View>
          ) : detailTab === 'responsibilities' ? (
            <View style={{ gap: 10 }}>
              {detailQuery.data.responsibilities.map((r) => (
                <View key={r.id} style={styles.allocRow}>
                  <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>• {r.title}</Text>
                  <Pressable onPress={() => handleDeleteResp(r.id)}>
                    <Trash2 size={15} color={theme.danger} />
                  </Pressable>
                </View>
              ))}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Input
                    placeholder="Add responsibility..."
                    value={respTitle}
                    onChangeText={setRespTitle}
                  />
                </View>
                <Button title="Add" onPress={handleAddResponsibility} loading={saving} />
              </View>
            </View>
          ) : (
            <View style={{ gap: 6 }}>
              {(historyQuery.data?.history || []).length === 0 ? (
                <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                  No head assignment history yet.
                </Text>
              ) : (
                historyQuery.data!.history.map((h) => (
                  <View key={h.id} style={styles.allocRow}>
                    <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>{h.employee_name}</Text>
                    <Badge label={h.status} tone={h.status === 'ACTIVE' ? 'success' : 'neutral'} />
                  </View>
                ))
              )}
            </View>
          )
        ) : null}
      </ModalDialog>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: SPACING.lg },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  headerActions: { flexDirection: 'row', gap: SPACING.sm, flexWrap: 'wrap' },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md },
  colStack: { flexDirection: 'column' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  chipText: { fontFamily: FONT_FAMILY.medium, fontSize: 12 },
  deptGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md },
  deptCard: { width: '100%', gap: 10 },
  deptCardDesktop: { width: '48.5%', minWidth: 280 },
  deptTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  deptMeta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  deptActions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  treeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  colourChoice: { width: 28, height: 28, borderRadius: 14 },
  allocRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  staffPick: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
});
