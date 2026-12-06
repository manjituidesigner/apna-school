import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Award,
  BriefcaseBusiness,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  GitBranch,
  GraduationCap,
  Layers,
  LayoutGrid,
  Plus,
  Search,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react-native';
import {
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  Input,
  ModalDialog,
  Skeleton,
  StatCard,
  TableColumn,
  useToast,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { apiRequest } from '../services/api';
import { FONT_FAMILY, RADIUS, SPACING, TYPOGRAPHY } from '../theme/tokens';

interface DesignationItem {
  id: string;
  name: string;
  code: string | null;
  category: string;
  description: string | null;
  department_id: string | null;
  department_name?: string | null;
  grade_id: string | null;
  grade_name?: string | null;
  reporting_designation_id: string | null;
  reporting_to_name?: string | null;
  employment_category: string;
  is_teaching: boolean;
  responsibilities: string | null;
  status: string;
  employee_count?: number;
}

interface HierarchyNode extends DesignationItem {
  children: HierarchyNode[];
}

interface DesignationGrade {
  id: string;
  name: string;
  code: string | null;
  display_order: number;
  description: string | null;
}

interface DesignationsSummary {
  totalDesignations: number;
  activeDesignations: number;
  teachingDesignations: number;
  nonTeachingDesignations: number;
  employeesAssigned: number;
  unassignedDesignations: number;
}

interface DesignationDetailResponse {
  designation: DesignationItem;
  employees: { id: string; employee_code: string; full_name: string; mobile: string; status: string }[];
  history: { id: string; employee_name: string; effective_from: string; is_current: boolean }[];
}

interface EmployeeOption {
  id: string;
  employee_code: string;
  full_name: string;
  designation_name: string | null;
}

const CATEGORIES = [
  '',
  'LEADERSHIP',
  'TEACHING',
  'ADMINISTRATIVE',
  'ACCOUNTS',
  'HR',
  'TECHNICAL',
  'TRANSPORT',
  'LIBRARY',
  'CANTEEN',
  'SECURITY',
  'SUPPORT',
];

const TEMPLATES = [
  { name: 'Principal', code: 'PRIN', category: 'LEADERSHIP', isTeaching: false },
  { name: 'Vice Principal', code: 'VP', category: 'LEADERSHIP', isTeaching: false },
  { name: 'PGT (Post Graduate Teacher)', code: 'PGT', category: 'TEACHING', isTeaching: true },
  { name: 'TGT (Trained Graduate Teacher)', code: 'TGT', category: 'TEACHING', isTeaching: true },
  { name: 'PRT (Primary Teacher)', code: 'PRT', category: 'TEACHING', isTeaching: true },
  { name: 'Accountant', code: 'ACC', category: 'ACCOUNTS', isTeaching: false },
  { name: 'Librarian', code: 'LIB', category: 'LIBRARY', isTeaching: false },
  { name: 'Transport Manager', code: 'TRM', category: 'TRANSPORT', isTeaching: false },
  { name: 'Driver', code: 'DRV', category: 'TRANSPORT', isTeaching: false },
  { name: 'Security Guard', code: 'SEC', category: 'SECURITY', isTeaching: false },
];

export function DesignationsScreen() {
  const { token, user } = useAuth();
  const { theme } = useTheme();
  const { showToast } = useToast();
  const { isMobile } = useResponsive();
  const queryClient = useQueryClient();

  const [viewMode, setViewMode] = useState<'directory' | 'hierarchy'>('directory');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [saving, setSaving] = useState(false);

  // Create / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingDesig, setEditingDesig] = useState<DesignationItem | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [category, setCategory] = useState('TEACHING');
  const [isTeaching, setIsTeaching] = useState(true);
  const [gradeId, setGradeId] = useState('');
  const [reportingId, setReportingId] = useState('');
  const [responsibilities, setResponsibilities] = useState('');
  const [description, setDescription] = useState('');

  // Grades modal
  const [gradesOpen, setGradesOpen] = useState(false);
  const [gradeName, setGradeName] = useState('');
  const [gradeCode, setGradeCode] = useState('');
  const [gradeOrder, setGradeOrder] = useState('1');

  // Detail & Employee Mapping modal
  const [detailId, setDetailId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'overview' | 'employees' | 'history'>('overview');
  const [empSearch, setEmpSearch] = useState('');

  const summaryQuery = useQuery({
    queryKey: ['designations-summary', user?.schoolId],
    queryFn: () =>
      apiRequest<{ summary: DesignationsSummary }>('/school/designations/summary', {}, token),
    enabled: Boolean(token),
  });

  const desigsQuery = useQuery({
    queryKey: ['designations-list', user?.schoolId, search, catFilter],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('q', search.trim());
      if (catFilter) qs.set('category', catFilter);
      return apiRequest<{ designations: DesignationItem[] }>(
        `/school/designations?${qs.toString()}`,
        {},
        token
      );
    },
    enabled: Boolean(token),
  });

  const hierarchyQuery = useQuery({
    queryKey: ['designations-hierarchy', user?.schoolId],
    queryFn: () =>
      apiRequest<{ hierarchy: HierarchyNode[] }>('/school/designations/hierarchy', {}, token),
    enabled: Boolean(token && viewMode === 'hierarchy'),
  });

  const gradesQuery = useQuery({
    queryKey: ['designation-grades', user?.schoolId],
    queryFn: () =>
      apiRequest<{ grades: DesignationGrade[] }>('/school/designation-grades', {}, token),
    enabled: Boolean(token && (formOpen || gradesOpen)),
  });

  const detailQuery = useQuery({
    queryKey: ['designation-detail', detailId],
    queryFn: () =>
      apiRequest<DesignationDetailResponse>(`/school/designations/${detailId}`, {}, token),
    enabled: Boolean(token && detailId),
  });

  const employeesQuery = useQuery({
    queryKey: ['employees-for-designation', user?.schoolId],
    queryFn: () =>
      apiRequest<{ employees: EmployeeOption[] }>('/school/employees?limit=50', {}, token),
    enabled: Boolean(token && detailId),
  });

  function openCreate() {
    setEditingDesig(null);
    setName('');
    setCode('');
    setCategory('TEACHING');
    setIsTeaching(true);
    setGradeId('');
    setReportingId('');
    setResponsibilities('');
    setDescription('');
    setFormOpen(true);
  }

  function openEdit(item: DesignationItem, duplicate = false) {
    setEditingDesig(duplicate ? null : item);
    setName(duplicate ? `${item.name} Copy` : item.name);
    setCode(duplicate ? '' : item.code || '');
    setCategory(item.category);
    setIsTeaching(item.is_teaching);
    setGradeId(item.grade_id || '');
    setReportingId(item.reporting_designation_id || '');
    setResponsibilities(item.responsibilities || '');
    setDescription(item.description || '');
    setFormOpen(true);
  }

  async function handleSaveDesignation() {
    if (!name.trim()) {
      showToast('Designation name is required', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        code: code.trim() || null,
        category,
        isTeaching,
        gradeId: gradeId || null,
        reportingDesignationId: reportingId || null,
        responsibilities: responsibilities.trim() || null,
        description: description.trim() || null,
      };
      if (editingDesig) {
        await apiRequest(
          `/school/designations/${editingDesig.id}`,
          { method: 'PUT', body: JSON.stringify(payload) },
          token
        );
        showToast('Designation updated!', 'success');
      } else {
        await apiRequest(
          '/school/designations',
          { method: 'POST', body: JSON.stringify(payload) },
          token
        );
        showToast('Designation created!', 'success');
      }
      setFormOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['designations-list'] });
      await queryClient.invalidateQueries({ queryKey: ['designations-summary'] });
      await queryClient.invalidateQueries({ queryKey: ['designations-hierarchy'] });
    } catch (err: any) {
      showToast(err?.message || 'Could not save designation', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateGrade() {
    if (!gradeName.trim()) return;
    setSaving(true);
    try {
      await apiRequest(
        '/school/designation-grades',
        {
          method: 'POST',
          body: JSON.stringify({
            name: gradeName.trim(),
            code: gradeCode.trim() || null,
            displayOrder: Number(gradeOrder) || 1,
          }),
        },
        token
      );
      setGradeName('');
      setGradeCode('');
      await queryClient.invalidateQueries({ queryKey: ['designation-grades'] });
      showToast('Grade created!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to create grade', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleAssignEmployee(employeeId: string) {
    if (!detailId) return;
    setSaving(true);
    try {
      await apiRequest(
        `/school/employees/${employeeId}/designation`,
        { method: 'PUT', body: JSON.stringify({ designationId: detailId }) },
        token
      );
      showToast('Employee assigned to designation!', 'success');
      await queryClient.invalidateQueries({ queryKey: ['designation-detail', detailId] });
      await queryClient.invalidateQueries({ queryKey: ['designations-list'] });
      await queryClient.invalidateQueries({ queryKey: ['designations-summary'] });
    } catch (err: any) {
      showToast(err?.message || 'Failed to assign employee', 'error');
    } finally {
      setSaving(false);
    }
  }

  const summary = summaryQuery.data?.summary;
  const designations = desigsQuery.data?.designations || [];
  const filteredEmps = (employeesQuery.data?.employees || []).filter((e) =>
    e.full_name.toLowerCase().includes(empSearch.trim().toLowerCase())
  );

  function renderTree(node: HierarchyNode, depth = 0) {
    return (
      <View key={node.id} style={{ marginLeft: depth * 18, gap: 8 }}>
        <Card style={{ borderLeftWidth: 4, borderLeftColor: theme.primary }}>
          <View style={styles.treeRow}>
            <View style={{ flex: 1 }}>
              <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>{node.name}</Text>
              <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                {node.grade_name || node.category} • {node.employee_count ?? 0} employees
              </Text>
            </View>
            <Badge label={node.is_teaching ? 'Teaching' : 'Non-Teaching'} tone="primary" />
          </View>
        </Card>
        {node.children.map((ch) => renderTree(ch, depth + 1))}
      </View>
    );
  }

  const columns: TableColumn<DesignationItem>[] = [
    {
      key: 'name',
      label: 'Designation',
      flex: 1.6,
      render: (row) => (
        <View>
          <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>{row.name}</Text>
          <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
            {row.code || row.category} {row.grade_name ? `• ${row.grade_name}` : ''}
          </Text>
        </View>
      ),
    },
    {
      key: 'category',
      label: 'Category',
      flex: 1.1,
      render: (row) => <Badge label={row.category} tone="primary" />,
    },
    {
      key: 'reporting',
      label: 'Reports To',
      flex: 1.2,
      render: (row) => (
        <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
          {row.reporting_to_name || 'Top Level'}
        </Text>
      ),
    },
    {
      key: 'count',
      label: 'Employees',
      flex: 0.8,
      render: (row) => (
        <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>{row.employee_count ?? 0}</Text>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      flex: 1.3,
      render: (row) => (
        <View style={styles.rowActions}>
          <Pressable
            onPress={() => {
              setDetailTab('overview');
              setDetailId(row.id);
            }}
            style={styles.iconBtn}
          >
            <Eye size={16} color={theme.primary} />
          </Pressable>
          <Pressable
            onPress={() => {
              setDetailTab('employees');
              setDetailId(row.id);
            }}
            style={styles.iconBtn}
          >
            <UserPlus size={16} color={theme.success} />
          </Pressable>
          <Pressable onPress={() => openEdit(row, false)} style={styles.iconBtn}>
            <Edit3 size={16} color={theme.textMuted} />
          </Pressable>
          <Pressable onPress={() => openEdit(row, true)} style={styles.iconBtn}>
            <Copy size={15} color={theme.textMuted} />
          </Pressable>
        </View>
      ),
    },
  ];

  return (
    <View style={styles.page}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 220 }}>
          <Text style={[TYPOGRAPHY.pageHeading, { color: theme.text }]}>
            Designations &amp; Job Titles
          </Text>
          <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted, marginTop: 4 }]}>
            Define employee positions, job titles, grades and organizational responsibilities.
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Button
            title="Grades"
            variant="outline"
            onPress={() => setGradesOpen(true)}
            icon={<Layers size={15} color={theme.text} />}
          />
          <Button
            title={viewMode === 'directory' ? 'Hierarchy' : 'Directory'}
            variant="outline"
            onPress={() => setViewMode((v) => (v === 'directory' ? 'hierarchy' : 'directory'))}
            icon={
              viewMode === 'directory' ? (
                <GitBranch size={15} color={theme.text} />
              ) : (
                <LayoutGrid size={15} color={theme.text} />
              )
            }
          />
          <Button
            title="Add Designation"
            onPress={openCreate}
            icon={<Plus size={16} color={theme.buttonText} />}
          />
        </View>
      </View>

      {/* 6 KPI Cards */}
      <View style={[styles.kpiGrid, isMobile && styles.colStack]}>
        <StatCard
          title="Total Designations"
          value={summary?.totalDesignations ?? 0}
          tone="primary"
          icon={<Award size={20} color={theme.primary} />}
        />
        <StatCard
          title="Active"
          value={summary?.activeDesignations ?? 0}
          tone="success"
          icon={<CheckCircle2 size={20} color={theme.success} />}
        />
        <StatCard
          title="Teaching"
          value={summary?.teachingDesignations ?? 0}
          tone="teal"
          icon={<GraduationCap size={20} color={theme.teal} />}
        />
        <StatCard
          title="Non-Teaching"
          value={summary?.nonTeachingDesignations ?? 0}
          tone="purple"
          icon={<BriefcaseBusiness size={20} color={theme.purple} />}
        />
        <StatCard
          title="Employees Assigned"
          value={summary?.employeesAssigned ?? 0}
          tone="primary"
          icon={<Users size={20} color={theme.primary} />}
        />
        <StatCard
          title="Unassigned"
          value={summary?.unassignedDesignations ?? 0}
          tone="warning"
          icon={<AlertCircle size={20} color={theme.warning} />}
        />
      </View>

      {viewMode === 'hierarchy' ? (
        hierarchyQuery.isLoading ? (
          <Skeleton width="100%" height={120} />
        ) : !hierarchyQuery.data?.hierarchy?.length ? (
          <EmptyState
            icon={<GitBranch size={26} color={theme.textMuted} />}
            title="No reporting hierarchy yet"
            description="Create designations and link reporting positions to visualize hierarchy."
            actionLabel="Add Designation"
            onAction={openCreate}
          />
        ) : (
          <View style={{ gap: 10 }}>{hierarchyQuery.data.hierarchy.map((n) => renderTree(n))}</View>
        )
      ) : (
        <>
          <Card style={{ gap: SPACING.md }}>
            <Input
              placeholder="Search designation name or code..."
              value={search}
              onChangeText={setSearch}
              leftIcon={<Search size={17} color={theme.textMuted} />}
            />
            <View style={styles.chipWrap}>
              {CATEGORIES.map((c) => {
                const active = catFilter === c;
                return (
                  <Pressable
                    key={c || 'ALL'}
                    onPress={() => setCatFilter(c)}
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
                      {c || 'All Categories'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Card>

          {desigsQuery.isLoading ? (
            <Skeleton width="100%" height={120} />
          ) : designations.length === 0 ? (
            <EmptyState
              icon={<Award size={26} color={theme.textMuted} />}
              title="No designations created yet"
              description="Create positions like Principal, PGT, TGT, Accountant, Librarian, or Driver."
              actionLabel="Add Designation"
              onAction={openCreate}
            />
          ) : (
            <DataTable
              data={designations}
              columns={columns}
              keyExtractor={(r) => r.id}
              mobileTitle={(r) => r.name}
              mobileSubtitle={(r) =>
                `${r.category} • ${r.employee_count ?? 0} employees • Reports to: ${
                  r.reporting_to_name || 'Top Level'
                }`
              }
              mobileBadge={(r) => (
                <Pressable
                  onPress={() => {
                    setDetailTab('overview');
                    setDetailId(r.id);
                  }}
                >
                  <Eye size={17} color={theme.primary} />
                </Pressable>
              )}
            />
          )}
        </>
      )}

      {/* Create / Edit Designation Modal */}
      <ModalDialog
        visible={formOpen}
        title={editingDesig ? 'Edit Designation' : 'Create Designation'}
        onClose={() => setFormOpen(false)}
        confirmLabel={editingDesig ? 'Save Changes' : 'Create Designation'}
        onConfirm={handleSaveDesignation}
        loading={saving}
      >
        {!editingDesig ? (
          <>
            <Text style={[TYPOGRAPHY.label, { color: theme.textMuted }]}>Quick Templates</Text>
            <View style={styles.chipWrap}>
              {TEMPLATES.map((tpl) => (
                <Pressable
                  key={tpl.code}
                  onPress={() => {
                    setName(tpl.name);
                    setCode(tpl.code);
                    setCategory(tpl.category);
                    setIsTeaching(tpl.isTeaching);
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

        <Input label="Designation Name *" value={name} onChangeText={setName} />
        <Input label="Designation Code" value={code} onChangeText={setCode} placeholder="PGT" />

        <View style={styles.chipWrap}>
          {[true, false].map((val) => (
            <Pressable
              key={String(val)}
              onPress={() => setIsTeaching(val)}
              style={[
                styles.chip,
                {
                  borderColor: isTeaching === val ? theme.primary : theme.border,
                  backgroundColor: isTeaching === val ? theme.primaryLight : theme.surfaceMuted,
                },
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: isTeaching === val ? theme.primaryDark : theme.textMuted },
                ]}
              >
                {val ? 'Teaching' : 'Non-Teaching'}
              </Text>
            </Pressable>
          ))}
        </View>

        {(gradesQuery.data?.grades || []).length > 0 ? (
          <>
            <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Grade / Level</Text>
            <View style={styles.chipWrap}>
              {(gradesQuery.data?.grades || []).map((g) => (
                <Pressable
                  key={g.id}
                  onPress={() => setGradeId(g.id)}
                  style={[
                    styles.chip,
                    {
                      borderColor: gradeId === g.id ? theme.primary : theme.border,
                      backgroundColor: gradeId === g.id ? theme.primaryLight : theme.surfaceMuted,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: gradeId === g.id ? theme.primaryDark : theme.textMuted },
                    ]}
                  >
                    {g.name}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}

        {designations.length > 0 ? (
          <>
            <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Reports To (Optional)</Text>
            <View style={styles.chipWrap}>
              {designations
                .filter((d) => d.id !== editingDesig?.id)
                .slice(0, 6)
                .map((d) => (
                  <Pressable
                    key={d.id}
                    onPress={() => setReportingId(d.id)}
                    style={[
                      styles.chip,
                      {
                        borderColor: reportingId === d.id ? theme.primary : theme.border,
                        backgroundColor:
                          reportingId === d.id ? theme.primaryLight : theme.surfaceMuted,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: reportingId === d.id ? theme.primaryDark : theme.textMuted },
                      ]}
                    >
                      {d.name}
                    </Text>
                  </Pressable>
                ))}
            </View>
          </>
        ) : null}

        <Input
          label="Responsibilities"
          value={responsibilities}
          onChangeText={setResponsibilities}
        />
      </ModalDialog>

      {/* Grades Management Modal */}
      <ModalDialog
        visible={gradesOpen}
        title="Designation Grades & Levels"
        onClose={() => setGradesOpen(false)}
      >
        {(gradesQuery.data?.grades || []).map((g) => (
          <View key={g.id} style={styles.gradeRow}>
            <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>
              Level {g.display_order}: {g.name}
            </Text>
            {g.code ? <Badge label={g.code} tone="neutral" /> : null}
          </View>
        ))}
        <Input label="Grade Name" value={gradeName} onChangeText={setGradeName} placeholder="Level 1 — School Leadership" />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Input label="Code" value={gradeCode} onChangeText={setGradeCode} placeholder="L1" />
          </View>
          <View style={{ flex: 1 }}>
            <Input label="Order" value={gradeOrder} onChangeText={setGradeOrder} keyboardType="number-pad" />
          </View>
        </View>
        <Button title="Add Grade" onPress={handleCreateGrade} loading={saving} />
      </ModalDialog>

      {/* Designation Details & Employee Mapping Modal */}
      <ModalDialog
        visible={Boolean(detailId)}
        title={detailQuery.data?.designation.name || 'Designation Details'}
        subtitle={detailQuery.data?.designation.category}
        onClose={() => setDetailId(null)}
      >
        <View style={styles.chipWrap}>
          {(['overview', 'employees', 'history'] as const).map((t) => (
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
                Grade: {detailQuery.data.designation.grade_name || 'Not assigned'}
              </Text>
              <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
                Reports To: {detailQuery.data.designation.reporting_to_name || 'Top Level'}
              </Text>
              <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                Responsibilities: {detailQuery.data.designation.responsibilities || '—'}
              </Text>
            </View>
          ) : detailTab === 'employees' ? (
            <View style={{ gap: 10 }}>
              {detailQuery.data.employees.map((e) => (
                <Text key={e.id} style={[TYPOGRAPHY.label, { color: theme.text }]}>
                  • {e.full_name} ({e.employee_code})
                </Text>
              ))}
              <Input
                placeholder="Search employee to assign..."
                value={empSearch}
                onChangeText={setEmpSearch}
              />
              {filteredEmps.slice(0, 5).map((e) => (
                <Pressable
                  key={e.id}
                  onPress={() => handleAssignEmployee(e.id)}
                  style={[
                    styles.empPick,
                    { borderColor: theme.border, backgroundColor: theme.surfaceMuted },
                  ]}
                >
                  <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>
                    {e.full_name} ({e.employee_code})
                  </Text>
                  <UserCheck size={16} color={theme.success} />
                </Pressable>
              ))}
            </View>
          ) : (
            <View style={{ gap: 6 }}>
              {detailQuery.data.history.length === 0 ? (
                <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                  No assignment history yet.
                </Text>
              ) : (
                detailQuery.data.history.map((h) => (
                  <View key={h.id} style={styles.gradeRow}>
                    <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>{h.employee_name}</Text>
                    <Badge label={h.is_current ? 'Current' : 'Past'} tone={h.is_current ? 'success' : 'neutral'} />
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
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  chipText: { fontFamily: FONT_FAMILY.medium, fontSize: 12 },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: { padding: 4 },
  treeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  gradeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
  empPick: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
});
