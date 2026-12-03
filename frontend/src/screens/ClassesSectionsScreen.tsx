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
  GraduationCap,
  Layers,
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

type EducationalLevel =
  | 'PRE_PRIMARY'
  | 'PRIMARY'
  | 'MIDDLE'
  | 'SECONDARY'
  | 'SENIOR_SECONDARY';

interface SectionItem {
  id: string;
  class_id: string;
  name: string;
  code: string | null;
  capacity: number;
  room_number: string | null;
  floor: string | null;
  description: string | null;
  class_teacher_id: string | null;
  teacher_name?: string | null;
  enrolled_count?: number;
  status: string;
}

interface SchoolClassItem {
  id: string;
  name: string;
  code: string | null;
  display_order: number;
  educational_level: EducationalLevel;
  description: string | null;
  default_capacity: number;
  status: string;
  sections: SectionItem[];
  section_count: number;
  total_capacity: number;
  total_students: number;
}

interface ClassesResponse {
  classes: SchoolClassItem[];
  summary: {
    totalClasses: number;
    totalSections: number;
    totalEnrolledStudents: number;
    totalAvailableSeats: number;
    sectionsWithoutTeacher: number;
    atFullCapacity: number;
  };
}

interface TeacherItem {
  id: string;
  full_name: string;
  phone: string | null;
  role_name: string;
}

interface SectionDetailResponse {
  section: SectionItem & { class_name: string; teacher_phone?: string | null };
  students: { id: string; full_name: string; admission_no: string }[];
  teacherHistory: { id: string; teacher_name: string; assigned_at: string; is_current: boolean }[];
}

const LEVELS: { key: EducationalLevel | ''; label: string }[] = [
  { key: '', label: 'All Levels' },
  { key: 'PRE_PRIMARY', label: 'Pre-Primary' },
  { key: 'PRIMARY', label: 'Primary' },
  { key: 'MIDDLE', label: 'Middle' },
  { key: 'SECONDARY', label: 'Secondary' },
  { key: 'SENIOR_SECONDARY', label: 'Senior Sec.' },
];

export function ClassesSectionsScreen() {
  const { token, user } = useAuth();
  const { theme } = useTheme();
  const { showToast } = useToast();
  const { isMobile } = useResponsive();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<string>('');
  const [saving, setSaving] = useState(false);

  // Class modal
  const [classModalOpen, setClassModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<SchoolClassItem | null>(null);
  const [className, setClassName] = useState('');
  const [classCode, setClassCode] = useState('');
  const [displayOrder, setDisplayOrder] = useState('1');
  const [eduLevel, setEduLevel] = useState<EducationalLevel>('PRIMARY');
  const [defaultCapacity, setDefaultCapacity] = useState('40');
  const [classDesc, setClassDesc] = useState('');

  // Section modal
  const [sectionModalOpen, setSectionModalOpen] = useState(false);
  const [targetClassId, setTargetClassId] = useState<string | null>(null);
  const [editingSection, setEditingSection] = useState<SectionItem | null>(null);
  const [secName, setSecName] = useState('');
  const [secCode, setSecCode] = useState('');
  const [secCapacity, setSecCapacity] = useState('40');
  const [roomNumber, setRoomNumber] = useState('');
  const [floor, setFloor] = useState('');

  // Bulk modal
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkClassId, setBulkClassId] = useState('');
  const [bulkNames, setBulkNames] = useState('A, B, C');
  const [bulkCapacity, setBulkCapacity] = useState('40');

  // Teacher assign modal
  const [teacherModalSection, setTeacherModalSection] = useState<SectionItem | null>(null);
  const [teacherSearch, setTeacherSearch] = useState('');

  // Section Detail modal
  const [detailSectionId, setDetailSectionId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'overview' | 'students' | 'teacher' | 'room'>(
    'overview'
  );

  const classesQuery = useQuery({
    queryKey: ['school-classes', user?.schoolId, search, levelFilter],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('q', search.trim());
      if (levelFilter) qs.set('level', levelFilter);
      return apiRequest<ClassesResponse>(`/school/classes?${qs.toString()}`, {}, token);
    },
    enabled: Boolean(token),
  });

  const teachersQuery = useQuery({
    queryKey: ['available-teachers', user?.schoolId],
    queryFn: () => apiRequest<{ teachers: TeacherItem[] }>('/school/teachers/available', {}, token),
    enabled: Boolean(token && teacherModalSection),
  });

  const detailQuery = useQuery({
    queryKey: ['section-detail', detailSectionId],
    queryFn: () =>
      apiRequest<SectionDetailResponse>(`/school/sections/${detailSectionId}`, {}, token),
    enabled: Boolean(token && detailSectionId),
  });

  function openCreateClass() {
    setEditingClass(null);
    setClassName('');
    setClassCode('');
    setDisplayOrder(String((classesQuery.data?.classes.length || 0) + 1));
    setEduLevel('PRIMARY');
    setDefaultCapacity('40');
    setClassDesc('');
    setClassModalOpen(true);
  }

  function openEditClass(cls: SchoolClassItem) {
    setEditingClass(cls);
    setClassName(cls.name);
    setClassCode(cls.code || '');
    setDisplayOrder(String(cls.display_order));
    setEduLevel(cls.educational_level);
    setDefaultCapacity(String(cls.default_capacity));
    setClassDesc(cls.description || '');
    setClassModalOpen(true);
  }

  async function handleSaveClass() {
    if (!className.trim()) {
      showToast('Class name is required', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: className.trim(),
        code: classCode.trim() || null,
        displayOrder: Number(displayOrder) || 1,
        educationalLevel: eduLevel,
        defaultCapacity: Number(defaultCapacity) || 40,
        description: classDesc.trim() || null,
      };
      if (editingClass) {
        await apiRequest(
          `/school/classes/${editingClass.id}`,
          { method: 'PUT', body: JSON.stringify(payload) },
          token
        );
        showToast('Class updated!', 'success');
      } else {
        await apiRequest(
          '/school/classes',
          { method: 'POST', body: JSON.stringify(payload) },
          token
        );
        showToast('Class created!', 'success');
      }
      setClassModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['school-classes'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
    } catch (err: any) {
      showToast(err?.message || 'Could not save class', 'error');
    } finally {
      setSaving(false);
    }
  }

  function openAddSection(cls: SchoolClassItem) {
    setTargetClassId(cls.id);
    setEditingSection(null);
    setSecName('');
    setSecCode('');
    setSecCapacity(String(cls.default_capacity || 40));
    setRoomNumber('');
    setFloor('');
    setSectionModalOpen(true);
  }

  function openEditSection(sec: SectionItem) {
    setTargetClassId(sec.class_id);
    setEditingSection(sec);
    setSecName(sec.name);
    setSecCode(sec.code || '');
    setSecCapacity(String(sec.capacity || 40));
    setRoomNumber(sec.room_number || '');
    setFloor(sec.floor || '');
    setSectionModalOpen(true);
  }

  async function handleSaveSection() {
    if (!secName.trim()) {
      showToast('Section name is required', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: secName.trim(),
        code: secCode.trim() || null,
        capacity: Number(secCapacity) || 40,
        roomNumber: roomNumber.trim() || null,
        floor: floor.trim() || null,
      };
      if (editingSection) {
        await apiRequest(
          `/school/sections/${editingSection.id}`,
          { method: 'PUT', body: JSON.stringify(payload) },
          token
        );
        showToast('Section updated!', 'success');
      } else if (targetClassId) {
        await apiRequest(
          `/school/classes/${targetClassId}/sections`,
          { method: 'POST', body: JSON.stringify(payload) },
          token
        );
        showToast('Section created!', 'success');
      }
      setSectionModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['school-classes'] });
    } catch (err: any) {
      showToast(err?.message || 'Could not save section', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleBulkCreate() {
    const names = bulkNames
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!bulkClassId || names.length === 0) {
      showToast('Select a class and enter section names (e.g. A, B, C)', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await apiRequest<{ count: number }>(
        '/school/classes/bulk-sections',
        {
          method: 'POST',
          body: JSON.stringify({
            classId: bulkClassId,
            sections: names,
            capacity: Number(bulkCapacity) || 40,
          }),
        },
        token
      );
      showToast(`${res.count} section(s) created!`, 'success');
      setBulkOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['school-classes'] });
    } catch (err: any) {
      showToast(err?.message || 'Bulk creation failed', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleAssignTeacher(teacherId: string) {
    if (!teacherModalSection) return;
    setSaving(true);
    try {
      await apiRequest(
        `/school/sections/${teacherModalSection.id}/class-teacher`,
        { method: 'PUT', body: JSON.stringify({ teacherId }) },
        token
      );
      showToast('Class teacher assigned!', 'success');
      setTeacherModalSection(null);
      await queryClient.invalidateQueries({ queryKey: ['school-classes'] });
    } catch (err: any) {
      showToast(err?.message || 'Failed to assign teacher', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteSection(sec: SectionItem) {
    try {
      await apiRequest(`/school/sections/${sec.id}`, { method: 'DELETE' }, token);
      showToast(`Section ${sec.name} removed`, 'info');
      await queryClient.invalidateQueries({ queryKey: ['school-classes'] });
    } catch (err: any) {
      showToast(err?.message || 'Cannot delete section', 'error');
    }
  }

  const summary = classesQuery.data?.summary;
  const classes = classesQuery.data?.classes || [];
  const filteredTeachers = (teachersQuery.data?.teachers || []).filter((t) =>
    t.full_name.toLowerCase().includes(teacherSearch.trim().toLowerCase())
  );

  return (
    <View style={styles.page}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 220 }}>
          <Text style={[TYPOGRAPHY.pageHeading, { color: theme.text }]}>
            Classes &amp; Sections
          </Text>
          <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted, marginTop: 4 }]}>
            Organize school classes, sections, class teachers and student capacity.
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Button
            title="Bulk Sections"
            variant="outline"
            onPress={() => {
              if (classes.length > 0 && !bulkClassId) setBulkClassId(classes[0].id);
              setBulkOpen(true);
            }}
            icon={<Layers size={16} color={theme.text} />}
          />
          <Button
            title="Add Class"
            onPress={openCreateClass}
            icon={<Plus size={16} color={theme.buttonText} />}
          />
        </View>
      </View>

      {/* 6 KPI Cards */}
      <View style={[styles.kpiGrid, isMobile && styles.colStack]}>
        <StatCard
          title="Total Classes"
          value={summary?.totalClasses ?? 0}
          tone="primary"
          icon={<BookOpen size={20} color={theme.primary} />}
        />
        <StatCard
          title="Total Sections"
          value={summary?.totalSections ?? 0}
          tone="teal"
          icon={<Layers size={20} color={theme.teal} />}
        />
        <StatCard
          title="Enrolled Students"
          value={summary?.totalEnrolledStudents ?? 0}
          tone="success"
          icon={<GraduationCap size={20} color={theme.success} />}
        />
        <StatCard
          title="Available Seats"
          value={summary?.totalAvailableSeats ?? 0}
          tone="purple"
          icon={<Users size={20} color={theme.purple} />}
        />
        <StatCard
          title="Without Teacher"
          value={summary?.sectionsWithoutTeacher ?? 0}
          tone="warning"
          icon={<AlertCircle size={20} color={theme.warning} />}
        />
        <StatCard
          title="At Full Capacity"
          value={summary?.atFullCapacity ?? 0}
          tone="danger"
          icon={<Building2 size={20} color={theme.danger} />}
        />
      </View>

      {/* Search & Level Filter */}
      <Card style={{ gap: SPACING.md }}>
        <Input
          placeholder="Search class name or code..."
          value={search}
          onChangeText={setSearch}
          leftIcon={<Search size={17} color={theme.textMuted} />}
        />
        <View style={styles.chipWrap}>
          {LEVELS.map((lvl) => {
            const active = levelFilter === lvl.key;
            return (
              <Pressable
                key={lvl.label}
                onPress={() => setLevelFilter(lvl.key)}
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
                  {lvl.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      {/* Class & Section Visual Cards */}
      {classesQuery.isLoading ? (
        <Card style={{ gap: 12 }}>
          <Skeleton width="40%" height={22} />
          <Skeleton width="100%" height={54} />
        </Card>
      ) : classes.length === 0 ? (
        <EmptyState
          icon={<BookOpen size={26} color={theme.textMuted} />}
          title="No classes configured yet"
          description="Create your first class (e.g. Nursery, Class 1, Class 10) and add sections."
          actionLabel="Add Class"
          onAction={openCreateClass}
        />
      ) : (
        <View style={{ gap: SPACING.md }}>
          {classes.map((cls) => {
            const pct =
              cls.total_capacity > 0
                ? Math.min(100, Math.round((cls.total_students / cls.total_capacity) * 100))
                : 0;
            const barColor =
              pct >= 95 ? theme.danger : pct >= 75 ? theme.warning : theme.success;

            return (
              <Card key={cls.id} style={{ gap: SPACING.md }}>
                <View style={styles.classHeader}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <Text style={[TYPOGRAPHY.sectionHeading, { color: theme.text }]}>
                        {cls.name}
                      </Text>
                      <Badge label={cls.educational_level} tone="primary" />
                      <Badge label={cls.status} tone={cls.status === 'ACTIVE' ? 'success' : 'neutral'} />
                    </View>
                    <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                      {cls.section_count} section(s) • {cls.total_students} / {cls.total_capacity}{' '}
                      students ({pct}% capacity)
                    </Text>
                  </View>

                  <View style={styles.classBtns}>
                    <Button
                      title="Edit"
                      variant="outline"
                      onPress={() => openEditClass(cls)}
                      icon={<Edit3 size={14} color={theme.text} />}
                    />
                    <Button
                      title="Add Section"
                      variant="secondary"
                      onPress={() => openAddSection(cls)}
                      icon={<Plus size={14} color={theme.primaryDark} />}
                    />
                  </View>
                </View>

                {/* Capacity Bar */}
                <View style={[styles.progressTrack, { backgroundColor: theme.surfaceMuted }]}>
                  <View
                    style={[styles.progressFill, { width: `${pct}%`, backgroundColor: barColor }]}
                  />
                </View>

                {/* Sections List */}
                {cls.sections.length === 0 ? (
                  <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                    No sections added yet. Click &quot;Add Section&quot; to create Section A, B, etc.
                  </Text>
                ) : (
                  <View style={{ gap: 8 }}>
                    {cls.sections.map((sec) => (
                      <View
                        key={sec.id}
                        style={[
                          styles.sectionRow,
                          {
                            backgroundColor: theme.surfaceMuted,
                            borderColor: theme.border,
                          },
                        ]}
                      >
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>
                            Section {sec.name} — {sec.enrolled_count ?? 0} / {sec.capacity} Students
                          </Text>
                          <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                            Teacher: {sec.teacher_name || 'Unassigned'}
                            {sec.room_number ? ` • Room ${sec.room_number}` : ''}
                          </Text>
                        </View>

                        <View style={styles.rowActions}>
                          <Pressable
                            onPress={() => {
                              setDetailTab('overview');
                              setDetailSectionId(sec.id);
                            }}
                            style={styles.iconBtn}
                          >
                            <Eye size={16} color={theme.primary} />
                          </Pressable>
                          <Pressable
                            onPress={() => {
                              setTeacherSearch('');
                              setTeacherModalSection(sec);
                            }}
                            style={styles.iconBtn}
                          >
                            <UserPlus size={16} color={theme.success} />
                          </Pressable>
                          <Pressable onPress={() => openEditSection(sec)} style={styles.iconBtn}>
                            <Edit3 size={16} color={theme.textMuted} />
                          </Pressable>
                          <Pressable onPress={() => handleDeleteSection(sec)} style={styles.iconBtn}>
                            <Trash2 size={16} color={theme.danger} />
                          </Pressable>
                        </View>
                      </View>
                    ))}
                  </View>
                )}
              </Card>
            );
          })}
        </View>
      )}

      {/* Create / Edit Class Modal */}
      <ModalDialog
        visible={classModalOpen}
        title={editingClass ? 'Edit Class' : 'Add New Class'}
        onClose={() => setClassModalOpen(false)}
        confirmLabel={editingClass ? 'Save Class' : 'Create Class'}
        onConfirm={handleSaveClass}
        loading={saving}
      >
        <Input
          label="Class Name *"
          value={className}
          onChangeText={setClassName}
          placeholder="e.g. Nursery, Class 1, Class 10"
        />
        <View style={[styles.gridTwo, isMobile && styles.colStack]}>
          <View style={{ flex: 1 }}>
            <Input label="Class Code" value={classCode} onChangeText={setClassCode} placeholder="C1" />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              label="Display Order"
              value={displayOrder}
              onChangeText={setDisplayOrder}
              keyboardType="number-pad"
            />
          </View>
        </View>
        <Input
          label="Default Capacity"
          value={defaultCapacity}
          onChangeText={setDefaultCapacity}
          keyboardType="number-pad"
        />
        <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Educational Level</Text>
        <View style={styles.chipWrap}>
          {LEVELS.filter((l) => l.key !== '').map((lvl) => (
            <Pressable
              key={lvl.key}
              onPress={() => setEduLevel(lvl.key as EducationalLevel)}
              style={[
                styles.chip,
                {
                  borderColor: eduLevel === lvl.key ? theme.primary : theme.border,
                  backgroundColor:
                    eduLevel === lvl.key ? theme.primaryLight : theme.surfaceMuted,
                },
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: eduLevel === lvl.key ? theme.primaryDark : theme.textMuted },
                ]}
              >
                {lvl.label}
              </Text>
            </Pressable>
          ))}
        </View>
        <Input label="Description" value={classDesc} onChangeText={setClassDesc} />
      </ModalDialog>

      {/* Add / Edit Section Modal */}
      <ModalDialog
        visible={sectionModalOpen}
        title={editingSection ? 'Edit Section' : 'Add Section'}
        onClose={() => setSectionModalOpen(false)}
        confirmLabel="Save Section"
        onConfirm={handleSaveSection}
        loading={saving}
      >
        <Input label="Section Name *" value={secName} onChangeText={setSecName} placeholder="A, B, C" />
        <View style={[styles.gridTwo, isMobile && styles.colStack]}>
          <View style={{ flex: 1 }}>
            <Input label="Section Code" value={secCode} onChangeText={setSecCode} placeholder="C1-A" />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              label="Max Capacity"
              value={secCapacity}
              onChangeText={setSecCapacity}
              keyboardType="number-pad"
            />
          </View>
        </View>
        <View style={[styles.gridTwo, isMobile && styles.colStack]}>
          <View style={{ flex: 1 }}>
            <Input label="Room Number" value={roomNumber} onChangeText={setRoomNumber} placeholder="101" />
          </View>
          <View style={{ flex: 1 }}>
            <Input label="Floor" value={floor} onChangeText={setFloor} placeholder="Ground / 1st" />
          </View>
        </View>
      </ModalDialog>

      {/* Bulk Section Creation Modal */}
      <ModalDialog
        visible={bulkOpen}
        title="Bulk Create Sections"
        subtitle="Create multiple sections at once for a class."
        onClose={() => setBulkOpen(false)}
        confirmLabel="Create Sections"
        onConfirm={handleBulkCreate}
        loading={saving}
      >
        <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Select Class</Text>
        <View style={styles.chipWrap}>
          {classes.map((c) => (
            <Pressable
              key={c.id}
              onPress={() => setBulkClassId(c.id)}
              style={[
                styles.chip,
                {
                  borderColor: bulkClassId === c.id ? theme.primary : theme.border,
                  backgroundColor:
                    bulkClassId === c.id ? theme.primaryLight : theme.surfaceMuted,
                },
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: bulkClassId === c.id ? theme.primaryDark : theme.textMuted },
                ]}
              >
                {c.name}
              </Text>
            </Pressable>
          ))}
        </View>
        <Input
          label="Section Names (comma separated)"
          value={bulkNames}
          onChangeText={setBulkNames}
          placeholder="A, B, C"
        />
        <Input
          label="Capacity per Section"
          value={bulkCapacity}
          onChangeText={setBulkCapacity}
          keyboardType="number-pad"
        />
      </ModalDialog>

      {/* Assign Class Teacher Modal */}
      <ModalDialog
        visible={Boolean(teacherModalSection)}
        title={`Assign Class Teacher — Section ${teacherModalSection?.name || ''}`}
        onClose={() => setTeacherModalSection(null)}
      >
        <Input
          placeholder="Search teacher by name..."
          value={teacherSearch}
          onChangeText={setTeacherSearch}
          leftIcon={<Search size={16} color={theme.textMuted} />}
        />
        {teachersQuery.isLoading ? (
          <Skeleton width="100%" height={48} />
        ) : filteredTeachers.length === 0 ? (
          <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
            No active staff/teachers found. Add staff in Users first.
          </Text>
        ) : (
          <View style={{ gap: 8, maxHeight: 260 }}>
            {filteredTeachers.map((t) => (
              <Pressable
                key={t.id}
                onPress={() => handleAssignTeacher(t.id)}
                style={[
                  styles.teacherItem,
                  { borderColor: theme.border, backgroundColor: theme.surfaceMuted },
                ]}
              >
                <View>
                  <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>{t.full_name}</Text>
                  <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                    {t.role_name} {t.phone ? `• ${t.phone}` : ''}
                  </Text>
                </View>
                <UserCheck size={17} color={theme.primary} />
              </Pressable>
            ))}
          </View>
        )}
      </ModalDialog>

      {/* Section Details Modal */}
      <ModalDialog
        visible={Boolean(detailSectionId)}
        title={
          detailQuery.data
            ? `${detailQuery.data.section.class_name} — Section ${detailQuery.data.section.name}`
            : 'Section Details'
        }
        onClose={() => setDetailSectionId(null)}
      >
        <View style={styles.chipWrap}>
          {(['overview', 'students', 'teacher', 'room'] as const).map((t) => (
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
            <View style={{ gap: 6 }}>
              <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
                Capacity: {detailQuery.data.students.length} / {detailQuery.data.section.capacity}
              </Text>
              <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
                Class Teacher: {detailQuery.data.section.teacher_name || 'Unassigned'}
              </Text>
              <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                Status: {detailQuery.data.section.status}
              </Text>
            </View>
          ) : detailTab === 'students' ? (
            detailQuery.data.students.length === 0 ? (
              <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                No students enrolled in this section yet.
              </Text>
            ) : (
              detailQuery.data.students.map((st) => (
                <Text key={st.id} style={[TYPOGRAPHY.label, { color: theme.text }]}>
                  • {st.full_name} ({st.admission_no})
                </Text>
              ))
            )
          ) : detailTab === 'teacher' ? (
            detailQuery.data.teacherHistory.length === 0 ? (
              <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
                No class teacher assignment history yet.
              </Text>
            ) : (
              detailQuery.data.teacherHistory.map((h) => (
                <View key={h.id} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>{h.teacher_name}</Text>
                  <Badge label={h.is_current ? 'Current' : 'Past'} tone={h.is_current ? 'success' : 'neutral'} />
                </View>
              ))
            )
          ) : (
            <View style={{ gap: 6 }}>
              <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
                Room Number: {detailQuery.data.section.room_number || 'Not assigned'}
              </Text>
              <Text style={[TYPOGRAPHY.body, { color: theme.text }]}>
                Floor: {detailQuery.data.section.floor || 'Not specified'}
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
  classHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  classBtns: { flexDirection: 'row', gap: 8 },
  progressTrack: { height: 8, borderRadius: 4, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 4 },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    gap: SPACING.sm,
  },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: { padding: 4 },
  gridTwo: { flexDirection: 'row', gap: SPACING.sm },
  teacherItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
});
