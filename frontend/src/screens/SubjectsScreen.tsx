import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  BookOpen,
  Building2,
  CheckCircle2,
  Edit3,
  Eye,
  Layers,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react-native';
import {
  Badge,
  BadgeTone,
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

type SubjectCategory =
  | 'LANGUAGE'
  | 'MATHEMATICS'
  | 'SCIENCE'
  | 'SOCIAL_SCIENCE'
  | 'COMPUTER'
  | 'ARTS'
  | 'SPORTS'
  | 'GENERAL'
  | 'OTHER';

type SubjectType = 'COMPULSORY' | 'OPTIONAL' | 'ELECTIVE' | 'CO_CURRICULAR';

interface SubjectItem {
  id: string;
  name: string;
  code: string | null;
  description: string | null;
  category: SubjectCategory;
  type: SubjectType;
  colour: string;
  default_max_marks: number;
  default_passing_marks: number;
  status: string;
  assigned_classes_count?: number;
  assigned_teachers_count?: number;
}

interface SubjectsSummary {
  totalSubjects: number;
  activeSubjects: number;
  compulsorySubjects: number;
  optionalSubjects: number;
  classesUsingSubjects: number;
  subjectsWithoutTeachers: number;
}

interface ClassOption {
  id: string;
  name: string;
}

interface TeacherOption {
  id: string;
  full_name: string;
  role_name: string;
}

interface SubjectDetailResponse {
  subject: SubjectItem;
  assignedClasses: {
    id: string;
    class_id: string;
    class_name: string;
    section_name: string | null;
    subject_type: SubjectType;
    weekly_periods: number;
    maximum_marks: number;
    passing_marks: number;
  }[];
  assignedTeachers: {
    id: string;
    teacher_name: string;
    class_name: string;
    section_name: string | null;
  }[];
}

const CATEGORIES: { key: SubjectCategory | ''; label: string }[] = [
  { key: '', label: 'All' },
  { key: 'LANGUAGE', label: 'Language' },
  { key: 'MATHEMATICS', label: 'Math' },
  { key: 'SCIENCE', label: 'Science' },
  { key: 'SOCIAL_SCIENCE', label: 'Social' },
  { key: 'COMPUTER', label: 'Computer' },
  { key: 'ARTS', label: 'Arts' },
  { key: 'SPORTS', label: 'Sports' },
  { key: 'GENERAL', label: 'General' },
];

const TYPES: { key: SubjectType | ''; label: string }[] = [
  { key: '', label: 'All Types' },
  { key: 'COMPULSORY', label: 'Compulsory' },
  { key: 'OPTIONAL', label: 'Optional' },
  { key: 'ELECTIVE', label: 'Elective' },
  { key: 'CO_CURRICULAR', label: 'Co-curricular' },
];

const SUBJECT_COLOURS = ['#2563EB', '#16A34A', '#7C3AED', '#EA580C', '#0EA5E9', '#DB2777'];

function getTypeTone(t: SubjectType): BadgeTone {
  switch (t) {
    case 'COMPULSORY':
      return 'primary';
    case 'OPTIONAL':
      return 'purple';
    case 'ELECTIVE':
      return 'teal';
    default:
      return 'warning';
  }
}

export function SubjectsScreen() {
  const { token, user } = useAuth();
  const { theme } = useTheme();
  const { showToast } = useToast();
  const { isMobile } = useResponsive();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [saving, setSaving] = useState(false);

  // Create/Edit Subject modal
  const [subModalOpen, setSubModalOpen] = useState(false);
  const [editingSub, setEditingSub] = useState<SubjectItem | null>(null);
  const [subName, setSubName] = useState('');
  const [subCode, setSubCode] = useState('');
  const [subCategory, setSubCategory] = useState<SubjectCategory>('GENERAL');
  const [subType, setSubType] = useState<SubjectType>('COMPULSORY');
  const [subColour, setSubColour] = useState('#2563EB');
  const [maxMarks, setMaxMarks] = useState('100');
  const [passingMarks, setPassingMarks] = useState('33');
  const [subDesc, setSubDesc] = useState('');

  // Bulk Allocate modal
  const [bulkOpen, setBulkOpen] = useState(false);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedSubIds, setSelectedSubIds] = useState<string[]>([]);
  const [allocType, setAllocType] = useState<SubjectType>('COMPULSORY');
  const [weeklyPeriods, setWeeklyPeriods] = useState('5');

  // Detail & Teacher Assignment modal
  const [detailSubId, setDetailSubId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'overview' | 'classes' | 'teachers' | 'config'>(
    'overview'
  );
  const [teacherSearch, setTeacherSearch] = useState('');
  const [selectedClassSubjectId, setSelectedClassSubjectId] = useState('');

  const summaryQuery = useQuery({
    queryKey: ['subjects-summary', user?.schoolId],
    queryFn: () =>
      apiRequest<{ summary: SubjectsSummary }>('/school/subjects/summary', {}, token),
    enabled: Boolean(token),
  });

  const subjectsQuery = useQuery({
    queryKey: ['subjects-list', user?.schoolId, search, catFilter, typeFilter],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('q', search.trim());
      if (catFilter) qs.set('category', catFilter);
      if (typeFilter) qs.set('type', typeFilter);
      return apiRequest<{ subjects: SubjectItem[] }>(`/school/subjects?${qs.toString()}`, {}, token);
    },
    enabled: Boolean(token),
  });

  const classesQuery = useQuery({
    queryKey: ['classes-for-subjects', user?.schoolId],
    queryFn: () => apiRequest<{ classes: ClassOption[] }>('/school/classes', {}, token),
    enabled: Boolean(token && bulkOpen),
  });

  const detailQuery = useQuery({
    queryKey: ['subject-detail', detailSubId],
    queryFn: () =>
      apiRequest<SubjectDetailResponse>(`/school/subjects/${detailSubId}`, {}, token),
    enabled: Boolean(token && detailSubId),
  });

  const teachersQuery = useQuery({
    queryKey: ['available-teachers-subjects', user?.schoolId],
    queryFn: () => apiRequest<{ teachers: TeacherOption[] }>('/school/teachers/available', {}, token),
    enabled: Boolean(token && detailSubId),
  });

  function openCreateSubject() {
    setEditingSub(null);
    setSubName('');
    setSubCode('');
    setSubCategory('GENERAL');
    setSubType('COMPULSORY');
    setSubColour('#2563EB');
    setMaxMarks('100');
    setPassingMarks('33');
    setSubDesc('');
    setSubModalOpen(true);
  }

  function openEditSubject(item: SubjectItem) {
    setEditingSub(item);
    setSubName(item.name);
    setSubCode(item.code || '');
    setSubCategory(item.category);
    setSubType(item.type);
    setSubColour(item.colour || '#2563EB');
    setMaxMarks(String(item.default_max_marks || 100));
    setPassingMarks(String(item.default_passing_marks || 33));
    setSubDesc(item.description || '');
    setSubModalOpen(true);
  }

  async function handleSaveSubject() {
    if (!subName.trim()) {
      showToast('Subject name is required', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: subName.trim(),
        code: subCode.trim() || null,
        category: subCategory,
        type: subType,
        colour: subColour,
        defaultMaxMarks: Number(maxMarks) || 100,
        defaultPassingMarks: Number(passingMarks) || 33,
        description: subDesc.trim() || null,
      };
      if (editingSub) {
        await apiRequest(
          `/school/subjects/${editingSub.id}`,
          { method: 'PUT', body: JSON.stringify(payload) },
          token
        );
        showToast('Subject updated!', 'success');
      } else {
        await apiRequest(
          '/school/subjects',
          { method: 'POST', body: JSON.stringify(payload) },
          token
        );
        showToast('Subject created!', 'success');
      }
      setSubModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['subjects-list'] });
      await queryClient.invalidateQueries({ queryKey: ['subjects-summary'] });
    } catch (err: any) {
      showToast(err?.message || 'Could not save subject', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleBulkAllocate() {
    if (!selectedClassId || selectedSubIds.length === 0) {
      showToast('Select a class and at least one subject', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await apiRequest<{ count: number }>(
        '/school/subjects/bulk-allocation',
        {
          method: 'POST',
          body: JSON.stringify({
            classId: selectedClassId,
            subjectIds: selectedSubIds,
            subjectType: allocType,
            weeklyPeriods: Number(weeklyPeriods) || 5,
          }),
        },
        token
      );
      showToast(`${res.count} subject(s) allocated to class!`, 'success');
      setBulkOpen(false);
      setSelectedSubIds([]);
      await queryClient.invalidateQueries({ queryKey: ['subjects-list'] });
      await queryClient.invalidateQueries({ queryKey: ['subjects-summary'] });
    } catch (err: any) {
      showToast(err?.message || 'Bulk allocation failed', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleAssignTeacher(teacherId: string) {
    if (!detailSubId) return;
    const csId =
      selectedClassSubjectId || detailQuery.data?.assignedClasses[0]?.id;
    if (!csId) {
      showToast('Allocate this subject to a class first before assigning a teacher', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiRequest(
        `/school/subjects/${detailSubId}/teachers`,
        {
          method: 'POST',
          body: JSON.stringify({ classSubjectId: csId, teacherId }),
        },
        token
      );
      showToast('Subject teacher assigned!', 'success');
      await queryClient.invalidateQueries({ queryKey: ['subject-detail', detailSubId] });
      await queryClient.invalidateQueries({ queryKey: ['subjects-list'] });
      await queryClient.invalidateQueries({ queryKey: ['subjects-summary'] });
    } catch (err: any) {
      showToast(err?.message || 'Failed to assign teacher', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveClassAlloc(csId: string) {
    try {
      await apiRequest(`/school/class-subjects/${csId}`, { method: 'DELETE' }, token);
      showToast('Class allocation removed', 'info');
      await queryClient.invalidateQueries({ queryKey: ['subject-detail', detailSubId] });
      await queryClient.invalidateQueries({ queryKey: ['subjects-list'] });
    } catch (err: any) {
      showToast(err?.message || 'Could not remove allocation', 'error');
    }
  }

  async function handleRemoveTeacherAlloc(staId: string) {
    try {
      await apiRequest(`/school/subject-teacher-assignments/${staId}`, { method: 'DELETE' }, token);
      showToast('Teacher unassigned', 'info');
      await queryClient.invalidateQueries({ queryKey: ['subject-detail', detailSubId] });
      await queryClient.invalidateQueries({ queryKey: ['subjects-list'] });
    } catch (err: any) {
      showToast(err?.message || 'Could not unassign teacher', 'error');
    }
  }

  const summary = summaryQuery.data?.summary;
  const subjects = subjectsQuery.data?.subjects || [];
  const filteredTeachers = (teachersQuery.data?.teachers || []).filter((t) =>
    t.full_name.toLowerCase().includes(teacherSearch.trim().toLowerCase())
  );

  const columns: TableColumn<SubjectItem>[] = [
    {
      key: 'name',
      label: 'Subject',
      flex: 1.6,
      render: (row) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={[styles.colourDot, { backgroundColor: row.colour || theme.primary }]} />
          <View>
            <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>{row.name}</Text>
            {row.code ? (
              <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>{row.code}</Text>
            ) : null}
          </View>
        </View>
      ),
    },
    {
      key: 'category',
      label: 'Category',
      flex: 1,
      render: (row) => (
        <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>{row.category}</Text>
      ),
    },
    {
      key: 'type',
      label: 'Type',
      flex: 1,
      render: (row) => <Badge label={row.type} tone={getTypeTone(row.type)} />,
    },
    {
      key: 'allocations',
      label: 'Classes / Teachers',
      flex: 1.2,
      render: (row) => (
        <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
          {row.assigned_classes_count ?? 0} classes • {row.assigned_teachers_count ?? 0} teachers
        </Text>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      flex: 1.2,
      render: (row) => (
        <View style={styles.rowActions}>
          <Pressable
            onPress={() => {
              setDetailTab('overview');
              setDetailSubId(row.id);
            }}
            style={styles.iconBtn}
          >
            <Eye size={16} color={theme.primary} />
          </Pressable>
          <Pressable
            onPress={() => {
              setDetailTab('teachers');
              setDetailSubId(row.id);
            }}
            style={styles.iconBtn}
          >
            <UserPlus size={16} color={theme.success} />
          </Pressable>
          <Pressable onPress={() => openEditSubject(row)} style={styles.iconBtn}>
            <Edit3 size={16} color={theme.textMuted} />
          </Pressable>
        </View>
      ),
    },
  ];

  return (
    <View style={styles.page}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 220 }}>
          <Text style={[TYPOGRAPHY.pageHeading, { color: theme.text }]}>Subjects</Text>
          <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted, marginTop: 4 }]}>
            Manage subjects, class assignments and subject teachers.
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Button
            title="Allocate to Class"
            variant="outline"
            onPress={() => setBulkOpen(true)}
            icon={<Layers size={16} color={theme.text} />}
          />
          <Button
            title="Add Subject"
            onPress={openCreateSubject}
            icon={<Plus size={16} color={theme.buttonText} />}
          />
        </View>
      </View>

      {/* 6 KPI Cards */}
      <View style={[styles.kpiGrid, isMobile && styles.colStack]}>
        <StatCard
          title="Total Subjects"
          value={summary?.totalSubjects ?? 0}
          tone="primary"
          icon={<BookOpen size={20} color={theme.primary} />}
        />
        <StatCard
          title="Active Subjects"
          value={summary?.activeSubjects ?? 0}
          tone="success"
          icon={<CheckCircle2 size={20} color={theme.success} />}
        />
        <StatCard
          title="Compulsory"
          value={summary?.compulsorySubjects ?? 0}
          tone="teal"
          icon={<BookOpen size={20} color={theme.teal} />}
        />
        <StatCard
          title="Optional"
          value={summary?.optionalSubjects ?? 0}
          tone="purple"
          icon={<Layers size={20} color={theme.purple} />}
        />
        <StatCard
          title="Classes Using"
          value={summary?.classesUsingSubjects ?? 0}
          tone="primary"
          icon={<Building2 size={20} color={theme.primary} />}
        />
        <StatCard
          title="Without Teachers"
          value={summary?.subjectsWithoutTeachers ?? 0}
          tone="warning"
          icon={<AlertCircle size={20} color={theme.warning} />}
        />
      </View>

      {/* Search & Filters */}
      <Card style={{ gap: SPACING.md }}>
        <Input
          placeholder="Search subject name or code..."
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
        <View style={styles.chipWrap}>
          {TYPES.map((t) => {
            const active = typeFilter === t.key;
            return (
              <Pressable
                key={t.label}
                onPress={() => setTypeFilter(t.key)}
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
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      {/* Subject Master List */}
      {subjectsQuery.isLoading ? (
        <Card style={{ gap: 12 }}>
          <Skeleton width="100%" height={44} />
          <Skeleton width="100%" height={44} />
        </Card>
      ) : subjects.length === 0 ? (
        <EmptyState
          icon={<BookOpen size={26} color={theme.textMuted} />}
          title="No subjects configured yet"
          description="Create subjects like English, Mathematics, Science, or Computer Science."
          actionLabel="Add Subject"
          onAction={openCreateSubject}
        />
      ) : (
        <DataTable
          data={subjects}
          columns={columns}
          keyExtractor={(r) => r.id}
          mobileTitle={(r) => r.name}
          mobileSubtitle={(r) =>
            `${r.category} • ${r.assigned_classes_count ?? 0} classes • ${
              r.assigned_teachers_count ?? 0
            } teachers`
          }
          mobileBadge={(r) => (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Badge label={r.type} tone={getTypeTone(r.type)} />
              <Pressable
                onPress={() => {
                  setDetailTab('overview');
                  setDetailSubId(r.id);
                }}
              >
                <Eye size={17} color={theme.primary} />
              </Pressable>
            </View>
          )}
        />
      )}

      {/* Create / Edit Subject Modal */}
      <ModalDialog
        visible={subModalOpen}
        title={editingSub ? 'Edit Subject' : 'Create New Subject'}
        onClose={() => setSubModalOpen(false)}
        confirmLabel={editingSub ? 'Save Subject' : 'Create Subject'}
        onConfirm={handleSaveSubject}
        loading={saving}
      >
        <Input
          label="Subject Name *"
          value={subName}
          onChangeText={setSubName}
          placeholder="e.g. Mathematics, English, Punjabi"
        />
        <Input label="Subject Code" value={subCode} onChangeText={setSubCode} placeholder="MATH-101" />

        <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Category</Text>
        <View style={styles.chipWrap}>
          {CATEGORIES.filter((c) => c.key !== '').map((c) => (
            <Pressable
              key={c.key}
              onPress={() => setSubCategory(c.key as SubjectCategory)}
              style={[
                styles.chip,
                {
                  borderColor: subCategory === c.key ? theme.primary : theme.border,
                  backgroundColor:
                    subCategory === c.key ? theme.primaryLight : theme.surfaceMuted,
                },
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: subCategory === c.key ? theme.primaryDark : theme.textMuted },
                ]}
              >
                {c.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Subject Type</Text>
        <View style={styles.chipWrap}>
          {TYPES.filter((t) => t.key !== '').map((t) => (
            <Pressable
              key={t.key}
              onPress={() => setSubType(t.key as SubjectType)}
              style={[
                styles.chip,
                {
                  borderColor: subType === t.key ? theme.primary : theme.border,
                  backgroundColor:
                    subType === t.key ? theme.primaryLight : theme.surfaceMuted,
                },
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: subType === t.key ? theme.primaryDark : theme.textMuted },
                ]}
              >
                {t.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Accent Colour</Text>
        <View style={styles.chipWrap}>
          {SUBJECT_COLOURS.map((col) => (
            <Pressable
              key={col}
              onPress={() => setSubColour(col)}
              style={[
                styles.colourChoice,
                { backgroundColor: col, borderWidth: subColour === col ? 3 : 0, borderColor: '#111827' },
              ]}
            />
          ))}
        </View>

        <View style={[styles.gridTwo, isMobile && styles.colStack]}>
          <View style={{ flex: 1 }}>
            <Input
              label="Max Marks"
              value={maxMarks}
              onChangeText={setMaxMarks}
              keyboardType="number-pad"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              label="Passing Marks"
              value={passingMarks}
              onChangeText={setPassingMarks}
              keyboardType="number-pad"
            />
          </View>
        </View>
        <Input label="Description" value={subDesc} onChangeText={setSubDesc} />
      </ModalDialog>

      {/* Bulk Class Allocation Modal */}
      <ModalDialog
        visible={bulkOpen}
        title="Allocate Subjects to Class"
        subtitle="Select a class and multiple subjects to allocate together."
        onClose={() => setBulkOpen(false)}
        confirmLabel="Allocate Selected"
        onConfirm={handleBulkAllocate}
        loading={saving}
      >
        <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Select Class</Text>
        <View style={styles.chipWrap}>
          {(classesQuery.data?.classes || []).map((c) => (
            <Pressable
              key={c.id}
              onPress={() => setSelectedClassId(c.id)}
              style={[
                styles.chip,
                {
                  borderColor: selectedClassId === c.id ? theme.primary : theme.border,
                  backgroundColor:
                    selectedClassId === c.id ? theme.primaryLight : theme.surfaceMuted,
                },
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: selectedClassId === c.id ? theme.primaryDark : theme.textMuted },
                ]}
              >
                {c.name}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Select Subjects</Text>
        <View style={styles.chipWrap}>
          {subjects.map((s) => {
            const checked = selectedSubIds.includes(s.id);
            return (
              <Pressable
                key={s.id}
                onPress={() =>
                  setSelectedSubIds((prev) =>
                    prev.includes(s.id) ? prev.filter((id) => id !== s.id) : [...prev, s.id]
                  )
                }
                style={[
                  styles.chip,
                  {
                    borderColor: checked ? theme.primary : theme.border,
                    backgroundColor: checked ? theme.primaryLight : theme.surfaceMuted,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: checked ? theme.primaryDark : theme.textMuted },
                  ]}
                >
                  {checked ? '✓ ' : ''}
                  {s.name}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Input
          label="Weekly Periods"
          value={weeklyPeriods}
          onChangeText={setWeeklyPeriods}
          keyboardType="number-pad"
        />
      </ModalDialog>

      {/* Subject Details & Teacher Allocation Modal */}
      <ModalDialog
        visible={Boolean(detailSubId)}
        title={detailQuery.data?.subject.name || 'Subject Details'}
        subtitle={detailQuery.data?.subject.code || undefined}
        onClose={() => setDetailSubId(null)}
      >
        <View style={styles.chipWrap}>
          {(['overview', 'classes', 'teachers', 'config'] as const).map((t) => (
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
          <Skeleton width="100%" height={70} />
        ) : detailQuery.data ? (
          detailTab === 'overview' ? (
            <View style={{ gap: 8 }}>
              <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
                Category: {detailQuery.data.subject.category}
              </Text>
              <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
                Type: {detailQuery.data.subject.type}
              </Text>
              <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                {detailQuery.data.subject.description || 'No description'}
              </Text>
            </View>
          ) : detailTab === 'classes' ? (
            detailQuery.data.assignedClasses.length === 0 ? (
              <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                Not allocated to any class yet. Use &quot;Allocate to Class&quot; above.
              </Text>
            ) : (
              <View style={{ gap: 8 }}>
                {detailQuery.data.assignedClasses.map((cs) => (
                  <View key={cs.id} style={styles.allocRow}>
                    <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>
                      {cs.class_name} {cs.section_name ? `(${cs.section_name})` : ''} •{' '}
                      {cs.weekly_periods} periods/wk
                    </Text>
                    <Pressable onPress={() => handleRemoveClassAlloc(cs.id)}>
                      <Trash2 size={15} color={theme.danger} />
                    </Pressable>
                  </View>
                ))}
              </View>
            )
          ) : detailTab === 'teachers' ? (
            <View style={{ gap: 10 }}>
              {detailQuery.data.assignedTeachers.map((at) => (
                <View key={at.id} style={styles.allocRow}>
                  <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>
                    {at.teacher_name} — {at.class_name}
                  </Text>
                  <Pressable onPress={() => handleRemoveTeacherAlloc(at.id)}>
                    <Trash2 size={15} color={theme.danger} />
                  </Pressable>
                </View>
              ))}

              {detailQuery.data.assignedClasses.length > 0 ? (
                <>
                  <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>
                    Assign Teacher to Class
                  </Text>
                  <View style={styles.chipWrap}>
                    {detailQuery.data.assignedClasses.map((cs) => {
                      const active =
                        (selectedClassSubjectId || detailQuery.data!.assignedClasses[0].id) ===
                        cs.id;
                      return (
                        <Pressable
                          key={cs.id}
                          onPress={() => setSelectedClassSubjectId(cs.id)}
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
                            {cs.class_name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <Input
                    placeholder="Search teacher..."
                    value={teacherSearch}
                    onChangeText={setTeacherSearch}
                  />
                  {filteredTeachers.slice(0, 5).map((t) => (
                    <Pressable
                      key={t.id}
                      onPress={() => handleAssignTeacher(t.id)}
                      style={[
                        styles.teacherItem,
                        { borderColor: theme.border, backgroundColor: theme.surfaceMuted },
                      ]}
                    >
                      <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>
                        {t.full_name} ({t.role_name})
                      </Text>
                      <UserCheck size={16} color={theme.primary} />
                    </Pressable>
                  ))}
                </>
              ) : (
                <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                  Allocate this subject to a class first to assign teachers.
                </Text>
              )}
            </View>
          ) : (
            <View style={{ gap: 6 }}>
              <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
                Default Maximum Marks: {detailQuery.data.subject.default_max_marks}
              </Text>
              <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
                Default Passing Marks: {detailQuery.data.subject.default_passing_marks}
              </Text>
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
  colourDot: { width: 12, height: 12, borderRadius: 6 },
  colourChoice: { width: 28, height: 28, borderRadius: 14 },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: { padding: 4 },
  gridTwo: { flexDirection: 'row', gap: SPACING.sm },
  allocRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  teacherItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
});
