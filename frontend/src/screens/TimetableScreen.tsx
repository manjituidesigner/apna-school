import React, { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Layers,
  Play,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react-native';
import {
  Badge,
  BadgeTone,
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

type SubTab = 'builder' | 'periods' | 'rooms' | 'workload' | 'templates';

const WEEKDAYS = [
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
];

const PERIOD_TYPES = [
  'TEACHING',
  'ASSEMBLY',
  'SHORT_BREAK',
  'LUNCH_BREAK',
  'ACTIVITY',
  'SPORTS',
  'LIBRARY',
] as const;

function ttTone(status: string): BadgeTone {
  switch (status) {
    case 'PUBLISHED':
    case 'APPROVED':
    case 'ACTIVE':
      return 'success';
    case 'GENERATED':
    case 'UNDER_REVIEW':
      return 'primary';
    case 'CONFLICT_DETECTED':
    case 'CRITICAL':
      return 'danger';
    case 'DRAFT':
    case 'WARNING':
      return 'warning';
    default:
      return 'neutral';
  }
}

export function TimetableScreen() {
  const { theme } = useTheme();
  const { isMobile } = useResponsive();
  const { user, hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const isAdmin = user?.userType === 'SCHOOL_SUPER_ADMIN' || user?.userType === 'SUPER_ADMIN';
  const canCreate = isAdmin || hasPermission('timetable.create');
  const canPeriods = isAdmin || hasPermission('timetable.periods.manage');
  const canRooms = isAdmin || hasPermission('timetable.rooms.manage');
  const canEntries = isAdmin || hasPermission('timetable.entries.manage');
  const canGenerate = isAdmin || hasPermission('timetable.generate');
  const canPublish = isAdmin || hasPermission('timetable.publish');

  const [tab, setTab] = useState<SubTab>('builder');
  const [selectedTtId, setSelectedTtId] = useState<string>('');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedDay, setSelectedDay] = useState<number>(1);

  // Modals
  const [ttModalOpen, setTtModalOpen] = useState(false);
  const [ttName, setTtName] = useState('');
  const [ttSessionId, setTtSessionId] = useState('');

  const [periodModalOpen, setPeriodModalOpen] = useState(false);
  const [pNum, setPNum] = useState('1');
  const [pName, setPName] = useState('');
  const [pStart, setPStart] = useState('08:30');
  const [pEnd, setPEnd] = useState('09:10');
  const [pType, setPType] = useState<(typeof PERIOD_TYPES)[number]>('TEACHING');

  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [rName, setRName] = useState('');
  const [rNum, setRNum] = useState('');
  const [rCap, setRCap] = useState('40');

  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [assignPeriodId, setAssignPeriodId] = useState('');
  const [assignSubjectId, setAssignSubjectId] = useState('');
  const [assignTeacherId, setAssignTeacherId] = useState('');
  const [assignRoomId, setAssignRoomId] = useState('');

  const [tplModalOpen, setTplModalOpen] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplDesc, setTplDesc] = useState('');

  const [busy, setBusy] = useState(false);

  // Queries
  const dashQuery = useQuery({
    queryKey: ['timetable-dashboard'],
    queryFn: () => apiRequest<{ stats: Record<string, number> }>('/school/timetable/dashboard'),
  });

  const timetablesQuery = useQuery({
    queryKey: ['school-timetables'],
    queryFn: () => apiRequest<{ timetables: any[] }>('/school/timetable'),
  });

  const periodsQuery = useQuery({
    queryKey: ['timetable-periods'],
    queryFn: () => apiRequest<{ periods: any[] }>('/school/timetable/periods'),
  });

  const roomsQuery = useQuery({
    queryKey: ['timetable-rooms'],
    queryFn: () => apiRequest<{ rooms: any[] }>('/school/timetable/rooms'),
  });

  const workloadQuery = useQuery({
    queryKey: ['timetable-teacher-workload'],
    queryFn: () => apiRequest<{ teachers: any[] }>('/school/timetable/teacher-availability'),
  });

  const templatesQuery = useQuery({
    queryKey: ['timetable-templates'],
    queryFn: () => apiRequest<{ templates: any[] }>('/school/timetable/templates'),
  });

  const sessionsQuery = useQuery({
    queryKey: ['sessions-for-tt'],
    queryFn: () => apiRequest<{ sessions: Array<{ id: string; name: string }> }>('/school/academic-sessions'),
  });

  const classesQuery = useQuery({
    queryKey: ['classes-for-tt'],
    queryFn: () => apiRequest<{ classes: Array<{ id: string; name: string }> }>('/school/classes'),
  });

  const subjectsQuery = useQuery({
    queryKey: ['subjects-for-tt'],
    queryFn: () => apiRequest<{ subjects: Array<{ id: string; name: string }> }>('/school/subjects'),
  });

  useEffect(() => {
    if (!selectedTtId && timetablesQuery.data?.timetables?.length) {
      setSelectedTtId(timetablesQuery.data.timetables[0].id);
    }
  }, [timetablesQuery.data, selectedTtId]);

  useEffect(() => {
    if (!selectedClassId && classesQuery.data?.classes?.length) {
      setSelectedClassId(classesQuery.data.classes[0].id);
    }
  }, [classesQuery.data, selectedClassId]);

  const entriesQuery = useQuery({
    queryKey: ['timetable-entries', selectedTtId, selectedClassId],
    enabled: Boolean(selectedTtId),
    queryFn: () =>
      apiRequest<{ entries: any[] }>(
        `/school/timetable/${selectedTtId}/entries${selectedClassId ? `?classId=${selectedClassId}` : ''}`
      ),
  });

  const conflictsQuery = useQuery({
    queryKey: ['timetable-conflicts', selectedTtId],
    enabled: Boolean(selectedTtId),
    queryFn: () => apiRequest<{ conflicts: any[] }>(`/school/timetable/${selectedTtId}/conflicts`),
  });

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['timetable-dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['school-timetables'] });
    queryClient.invalidateQueries({ queryKey: ['timetable-periods'] });
    queryClient.invalidateQueries({ queryKey: ['timetable-rooms'] });
    queryClient.invalidateQueries({ queryKey: ['timetable-teacher-workload'] });
    queryClient.invalidateQueries({ queryKey: ['timetable-templates'] });
    queryClient.invalidateQueries({ queryKey: ['timetable-entries'] });
    queryClient.invalidateQueries({ queryKey: ['timetable-conflicts'] });
  };

  const activeTt = useMemo(
    () => (timetablesQuery.data?.timetables || []).find((t) => t.id === selectedTtId),
    [timetablesQuery.data, selectedTtId]
  );

  const handleCreateTimetable = async () => {
    const sessId = ttSessionId || sessionsQuery.data?.sessions?.[0]?.id;
    if (ttName.trim().length < 2 || !sessId) {
      toast.show('Timetable name and academic session are required', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest<{ timetable: any }>('/school/timetable', {
        method: 'POST',
        body: JSON.stringify({ name: ttName.trim(), academicSessionId: sessId }),
      });
      setSelectedTtId(res.timetable.id);
      setTtModalOpen(false);
      setTtName('');
      toast.show('Timetable draft created', 'success');
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Failed to create timetable', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddPeriod = async () => {
    if (pName.trim().length < 2) return;
    setBusy(true);
    try {
      await apiRequest('/school/timetable/periods', {
        method: 'POST',
        body: JSON.stringify({
          periodNumber: Number(pNum || 1),
          name: pName.trim(),
          startTime: pStart.trim(),
          endTime: pEnd.trim(),
          periodType: pType,
        }),
      });
      setPeriodModalOpen(false);
      setPName('');
      toast.show('Period added', 'success');
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Failed to add period', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddRoom = async () => {
    if (!rName.trim() || !rNum.trim()) return;
    setBusy(true);
    try {
      await apiRequest('/school/timetable/rooms', {
        method: 'POST',
        body: JSON.stringify({
          roomName: rName.trim(),
          roomNumber: rNum.trim(),
          seatingCapacity: Number(rCap || 40),
        }),
      });
      setRoomModalOpen(false);
      setRName('');
      setRNum('');
      toast.show('Room added', 'success');
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Failed to add room', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAssignEntry = async () => {
    const subId = assignSubjectId || subjectsQuery.data?.subjects?.[0]?.id;
    const tId = assignTeacherId || workloadQuery.data?.teachers?.[0]?.teacher_id;
    if (!selectedTtId || !selectedClassId || !assignPeriodId || !subId || !tId) {
      toast.show('Select class, period, subject and teacher', 'error');
      return;
    }
    setBusy(true);
    try {
      await apiRequest(`/school/timetable/${selectedTtId}/entries`, {
        method: 'POST',
        body: JSON.stringify({
          classId: selectedClassId,
          dayOfWeek: selectedDay,
          periodId: assignPeriodId,
          subjectId: subId,
          teacherId: tId,
          roomId: assignRoomId || null,
        }),
      });
      setAssignModalOpen(false);
      toast.show('Period assigned', 'success');
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Assignment conflict or error', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerate = async () => {
    if (!selectedTtId) return;
    setBusy(true);
    try {
      const res = await apiRequest<any>(`/school/timetable/${selectedTtId}/generate`, {
        method: 'POST',
      });
      toast.show(
        `Generated: ${res.job.scheduled_count} scheduled, ${res.job.unscheduled_count} unscheduled`,
        'info'
      );
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Generation failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePublish = async () => {
    if (!selectedTtId) return;
    setBusy(true);
    try {
      await apiRequest(`/school/timetable/${selectedTtId}/publish`, { method: 'POST' });
      toast.show('Timetable published to Teacher Portal!', 'success');
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Cannot publish timetable', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateVersion = async () => {
    if (!selectedTtId) return;
    setBusy(true);
    try {
      const res = await apiRequest<{ timetable: any }>(`/school/timetable/${selectedTtId}/create-version`, {
        method: 'POST',
      });
      setSelectedTtId(res.timetable.id);
      toast.show(`Created draft v${res.timetable.version_number}`, 'success');
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Failed to create version', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    const rows = entriesQuery.data?.entries || [];
    const header = 'Day,Period,Start,End,Class,Subject,Teacher,Room';
    const body = rows.map(
      (e) =>
        `${e.day_of_week},"${e.period_name}",${e.start_time},${e.end_time},"${e.class_name}","${e.subject_name}","${e.teacher_name}","${e.room_number || ''}"`
    );
    const csv = [header, ...body].join('\n');
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'school-timetable.csv';
      a.click();
      URL.revokeObjectURL(url);
    }
    toast.show(`Exported ${rows.length} timetable entries`, 'success');
  };

  const stats = dashQuery.data?.stats;

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.headerRow, isMobile && { flexDirection: 'column', alignItems: 'flex-start' }]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.breadcrumb, { color: theme.textMuted }]}>
            Dashboard / Academics / Timetable Management
          </Text>
          <Text style={[TYPOGRAPHY.pageTitle, { color: theme.text }]}>Timetable Management</Text>
          <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted, marginTop: 2 }]}>
            Create, manage and publish school schedules for classes, teachers and rooms.
          </Text>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Button
            title="Export CSV"
            variant="outline"
            icon={<Download size={15} color={theme.text} />}
            onPress={handleExportCsv}
          />
          {canCreate && (
            <Button
              title="Create Timetable"
              variant="primary"
              icon={<Plus size={15} color="#FFFFFF" />}
              onPress={() => setTtModalOpen(true)}
            />
          )}
        </View>
      </View>

      {/* 7 Real KPI StatCards */}
      {dashQuery.isLoading ? (
        <Skeleton height={96} />
      ) : (
        <View style={styles.kpiGrid}>
          <StatCard title="Classes" value={stats?.totalClasses ?? 0} icon={<BookOpen size={18} color={theme.primary} />} tone="primary" />
          <StatCard title="Sections" value={stats?.totalSections ?? 0} icon={<Layers size={18} color={theme.purple} />} tone="purple" />
          <StatCard title="Scheduled" value={stats?.scheduledPeriods ?? 0} icon={<Clock size={18} color={theme.success} />} tone="success" />
          <StatCard title="Teachers" value={stats?.assignedTeachers ?? 0} icon={<Users size={18} color={theme.teal} />} tone="teal" />
          <StatCard title="Unassigned" value={stats?.unassignedPeriods ?? 0} icon={<Calendar size={18} color={theme.warning} />} tone="warning" />
          <StatCard title="Conflicts" value={stats?.conflicts ?? 0} icon={<AlertTriangle size={18} color={theme.danger} />} tone="danger" />
          <StatCard title="Published" value={stats?.publishedTimetables ?? 0} icon={<CheckCircle2 size={18} color={theme.success} />} tone="success" />
        </View>
      )}

      {/* Sub-Tabs */}
      <View style={styles.tabBar}>
        {(
          [
            { key: 'builder', label: 'Builder & Grid' },
            { key: 'periods', label: 'Periods' },
            { key: 'rooms', label: 'Rooms' },
            { key: 'workload', label: 'Teacher Workload' },
            { key: 'templates', label: 'Templates' },
          ] as { key: SubTab; label: string }[]
        ).map((t) => {
          const active = tab === t.key;
          return (
            <Pressable
              key={t.key}
              onPress={() => setTab(t.key)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? theme.primary : theme.surface,
                  borderColor: active ? theme.primary : theme.border,
                },
              ]}
            >
              <Text
                style={{
                  fontSize: 13,
                  fontFamily: FONT_FAMILY.semiBold,
                  color: active ? '#FFFFFF' : theme.textMuted,
                }}
              >
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* TAB 1: BUILDER & GRID */}
      {tab === 'builder' && (
        <View style={{ gap: SPACING.md }}>
          <Card style={{ gap: 12 }}>
            {(timetablesQuery.data?.timetables || []).length === 0 ? (
              <EmptyState
                icon={<Calendar size={28} color={theme.textMuted} />}
                title="No timetables created yet"
                description="Create a timetable draft, configure periods, and auto-generate or assign classes."
                actionLabel={canCreate ? 'Create Timetable' : undefined}
                onAction={canCreate ? () => setTtModalOpen(true) : undefined}
              />
            ) : (
              <>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                  {timetablesQuery.data!.timetables.map((t) => {
                    const active = t.id === selectedTtId;
                    return (
                      <Pressable
                        key={t.id}
                        onPress={() => setSelectedTtId(t.id)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? theme.primaryLight : theme.surfaceMuted,
                            borderColor: active ? theme.primary : theme.border,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 12, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                          {t.name} (v{t.version_number})
                        </Text>
                      </Pressable>
                    );
                  })}
                  {activeTt && <Badge label={activeTt.status} tone={ttTone(activeTt.status)} />}
                </View>

                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {canGenerate && activeTt?.status !== 'PUBLISHED' && (
                    <Button
                      title="Auto-Generate"
                      variant="secondary"
                      icon={<Sparkles size={15} color={theme.primaryDark} />}
                      loading={busy}
                      onPress={handleGenerate}
                    />
                  )}
                  {canPublish && activeTt?.status !== 'PUBLISHED' && (
                    <Button
                      title="Publish"
                      variant="primary"
                      icon={<Play size={15} color="#FFFFFF" />}
                      loading={busy}
                      onPress={handlePublish}
                    />
                  )}
                  {canCreate && activeTt?.status === 'PUBLISHED' && (
                    <Button
                      title="Create New Version"
                      variant="secondary"
                      icon={<Copy size={15} color={theme.primaryDark} />}
                      loading={busy}
                      onPress={handleCreateVersion}
                    />
                  )}
                </View>

                {/* Class Selector */}
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {(classesQuery.data?.classes || []).map((c) => {
                    const active = c.id === selectedClassId;
                    return (
                      <Pressable
                        key={c.id}
                        onPress={() => setSelectedClassId(c.id)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? theme.primary : theme.surfaceMuted,
                            borderColor: active ? theme.primary : theme.border,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 12, color: active ? '#FFFFFF' : theme.text }}>
                          {c.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                {/* Weekday Tabs */}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {WEEKDAYS.map((w) => {
                    const active = selectedDay === w.day;
                    return (
                      <Pressable
                        key={w.day}
                        onPress={() => setSelectedDay(w.day)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? theme.primaryLight : theme.surfaceMuted,
                            borderColor: active ? theme.primary : theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 12,
                            fontFamily: FONT_FAMILY.semiBold,
                            color: active ? theme.primaryDark : theme.textMuted,
                          }}
                        >
                          {w.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {/* Period Rows for Selected Day & Class */}
                {(periodsQuery.data?.periods || []).length === 0 ? (
                  <Text style={{ fontSize: 13, color: theme.textMuted }}>
                    No periods configured yet. Go to the Periods tab to add school periods.
                  </Text>
                ) : (
                  <View style={{ gap: 8 }}>
                    {periodsQuery.data!.periods.map((p) => {
                      const isBreak = ['SHORT_BREAK', 'LUNCH_BREAK', 'ASSEMBLY'].includes(p.period_type);
                      const entry = (entriesQuery.data?.entries || []).find(
                        (e) => e.day_of_week === selectedDay && e.period_id === p.id
                      );
                      return (
                        <View key={p.id} style={[styles.listRow, { borderColor: theme.border }]}>
                          <View style={{ flex: 1 }}>
                            <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                              P{p.period_number}: {p.name} ({p.start_time} - {p.end_time})
                            </Text>
                            {isBreak ? (
                              <Text style={{ fontSize: 12, color: theme.textMuted }}>{p.period_type}</Text>
                            ) : entry ? (
                              <Text style={{ fontSize: 12, color: theme.primary }}>
                                {entry.subject_name} • {entry.teacher_name}
                                {entry.room_number ? ` • Room ${entry.room_number}` : ''}
                              </Text>
                            ) : (
                              <Text style={{ fontSize: 12, color: theme.textMuted }}>Unassigned</Text>
                            )}
                          </View>
                          {!isBreak && canEntries && activeTt?.status !== 'PUBLISHED' && (
                            entry ? (
                              <Pressable
                                onPress={async () => {
                                  await apiRequest(`/school/timetable/${selectedTtId}/entries/${entry.id}`, {
                                    method: 'DELETE',
                                  });
                                  refreshAll();
                                }}
                              >
                                <Trash2 size={16} color={theme.danger} />
                              </Pressable>
                            ) : (
                              <Button
                                title="+ Assign"
                                variant="outline"
                                onPress={() => {
                                  setAssignPeriodId(p.id);
                                  setAssignModalOpen(true);
                                }}
                              />
                            )
                          )}
                        </View>
                      );
                    })}
                  </View>
                )}
              </>
            )}
          </Card>

          {/* Conflicts Panel */}
          {(conflictsQuery.data?.conflicts || []).length > 0 && (
            <Card style={{ gap: 8 }}>
              <Text style={[TYPOGRAPHY.cardHeading, { color: theme.danger }]}>
                Detected Conflicts ({conflictsQuery.data!.conflicts.length})
              </Text>
              {conflictsQuery.data!.conflicts.map((c) => (
                <View key={c.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                      {c.conflict_type}
                    </Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>{c.description}</Text>
                  </View>
                  <Badge label={c.severity} tone={ttTone(c.severity)} />
                </View>
              ))}
            </Card>
          )}
        </View>
      )}

      {/* TAB 2: PERIODS */}
      {tab === 'periods' && (
        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>School Periods</Text>
            {canPeriods && (
              <Button title="Add Period" icon={<Plus size={15} color="#FFFFFF" />} onPress={() => setPeriodModalOpen(true)} />
            )}
          </View>
          {(periodsQuery.data?.periods || []).map((p) => (
            <View key={p.id} style={[styles.listRow, { borderColor: theme.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                  Period {p.period_number}: {p.name}
                </Text>
                <Text style={{ fontSize: 12, color: theme.textMuted }}>
                  {p.start_time} – {p.end_time} • {p.period_type}
                </Text>
              </View>
              {canPeriods && (
                <Pressable
                  onPress={async () => {
                    await apiRequest(`/school/timetable/periods/${p.id}`, { method: 'DELETE' });
                    refreshAll();
                  }}
                >
                  <Trash2 size={16} color={theme.danger} />
                </Pressable>
              )}
            </View>
          ))}
        </Card>
      )}

      {/* TAB 3: ROOMS */}
      {tab === 'rooms' && (
        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>Classrooms & Labs</Text>
            {canRooms && (
              <Button title="Add Room" icon={<Plus size={15} color="#FFFFFF" />} onPress={() => setRoomModalOpen(true)} />
            )}
          </View>
          {(roomsQuery.data?.rooms || []).map((r) => (
            <View key={r.id} style={[styles.listRow, { borderColor: theme.border }]}>
              <View>
                <Text style={{ fontSize: 14, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                  {r.room_name} ({r.room_number})
                </Text>
                <Text style={{ fontSize: 12, color: theme.textMuted }}>
                  {r.room_type} • Capacity: {r.seating_capacity}
                </Text>
              </View>
              <Badge label={r.is_active ? 'Active' : 'Inactive'} tone="success" />
            </View>
          ))}
        </Card>
      )}

      {/* TAB 4: TEACHER WORKLOAD */}
      {tab === 'workload' && (
        <Card style={{ gap: 10 }}>
          <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>Teacher Workload & Limits</Text>
          {(workloadQuery.data?.teachers || []).map((t) => (
            <View key={t.teacher_id} style={[styles.listRow, { borderColor: theme.border }]}>
              <View>
                <Text style={{ fontSize: 14, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                  {t.teacher_name}
                </Text>
                <Text style={{ fontSize: 12, color: theme.textMuted }}>
                  Max Daily: {t.max_daily_periods} • Max Weekly: {t.max_weekly_periods}
                </Text>
              </View>
              <Badge label={`${t.assigned_periods} Assigned`} tone="primary" />
            </View>
          ))}
        </Card>
      )}

      {/* TAB 5: TEMPLATES */}
      {tab === 'templates' && (
        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>Timetable Templates</Text>
            <Button title="New Template" icon={<Plus size={15} color="#FFFFFF" />} onPress={() => setTplModalOpen(true)} />
          </View>
          {(templatesQuery.data?.templates || []).map((tpl) => (
            <View key={tpl.id} style={[styles.listRow, { borderColor: theme.border }]}>
              <View>
                <Text style={{ fontSize: 14, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                  {tpl.name}
                </Text>
                <Text style={{ fontSize: 12, color: theme.textMuted }}>{tpl.description || 'Reusable template'}</Text>
              </View>
              <Badge label={tpl.status} tone="success" />
            </View>
          ))}
        </Card>
      )}

      {/* MODALS */}
      <ModalDialog
        visible={ttModalOpen}
        title="Create Timetable Draft"
        onClose={() => setTtModalOpen(false)}
        footer={
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
            <Button title="Cancel" variant="outline" onPress={() => setTtModalOpen(false)} />
            <Button title="Create" loading={busy} onPress={handleCreateTimetable} />
          </View>
        }
      >
        <View style={{ gap: 12 }}>
          <Input label="Timetable Name *" value={ttName} onChangeText={setTtName} placeholder="e.g., Term 1 Schedule 2026" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {(sessionsQuery.data?.sessions || []).map((s) => (
              <Pressable
                key={s.id}
                onPress={() => setTtSessionId(s.id)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: (ttSessionId || sessionsQuery.data?.sessions?.[0]?.id) === s.id ? theme.primary : theme.surfaceMuted,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 12, color: (ttSessionId || sessionsQuery.data?.sessions?.[0]?.id) === s.id ? '#FFFFFF' : theme.text }}>
                  {s.name}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </ModalDialog>

      <ModalDialog
        visible={periodModalOpen}
        title="Add School Period"
        onClose={() => setPeriodModalOpen(false)}
        footer={
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
            <Button title="Cancel" variant="outline" onPress={() => setPeriodModalOpen(false)} />
            <Button title="Save Period" loading={busy} onPress={handleAddPeriod} />
          </View>
        }
      >
        <View style={{ gap: 12 }}>
          <Input label="Period Number" value={pNum} onChangeText={setPNum} keyboardType="numeric" />
          <Input label="Period Name *" value={pName} onChangeText={setPName} placeholder="e.g., Period 1 or Lunch Break" />
          <Input label="Start Time (HH:mm)" value={pStart} onChangeText={setPStart} />
          <Input label="End Time (HH:mm)" value={pEnd} onChangeText={setPEnd} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {PERIOD_TYPES.map((pt) => (
              <Pressable
                key={pt}
                onPress={() => setPType(pt)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: pType === pt ? theme.primary : theme.surfaceMuted,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 11, color: pType === pt ? '#FFFFFF' : theme.text }}>{pt}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </ModalDialog>

      <ModalDialog
        visible={roomModalOpen}
        title="Add Classroom / Lab"
        onClose={() => setRoomModalOpen(false)}
        footer={
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
            <Button title="Cancel" variant="outline" onPress={() => setRoomModalOpen(false)} />
            <Button title="Save Room" loading={busy} onPress={handleAddRoom} />
          </View>
        }
      >
        <View style={{ gap: 12 }}>
          <Input label="Room Name *" value={rName} onChangeText={setRName} placeholder="e.g., Room 101" />
          <Input label="Room Number *" value={rNum} onChangeText={setRNum} placeholder="101" />
          <Input label="Seating Capacity" value={rCap} onChangeText={setRCap} keyboardType="numeric" />
        </View>
      </ModalDialog>

      <ModalDialog
        visible={assignModalOpen}
        title="Assign Subject & Teacher"
        onClose={() => setAssignModalOpen(false)}
        footer={
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
            <Button title="Cancel" variant="outline" onPress={() => setAssignModalOpen(false)} />
            <Button title="Assign" loading={busy} onPress={handleAssignEntry} />
          </View>
        }
      >
        <View style={{ gap: 12 }}>
          <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Subject</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {(subjectsQuery.data?.subjects || []).map((s) => (
              <Pressable
                key={s.id}
                onPress={() => setAssignSubjectId(s.id)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: (assignSubjectId || subjectsQuery.data?.subjects?.[0]?.id) === s.id ? theme.primary : theme.surfaceMuted,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 12, color: (assignSubjectId || subjectsQuery.data?.subjects?.[0]?.id) === s.id ? '#FFFFFF' : theme.text }}>
                  {s.name}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Teacher</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {(workloadQuery.data?.teachers || []).map((t) => (
              <Pressable
                key={t.teacher_id}
                onPress={() => setAssignTeacherId(t.teacher_id)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: (assignTeacherId || workloadQuery.data?.teachers?.[0]?.teacher_id) === t.teacher_id ? theme.primary : theme.surfaceMuted,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 12, color: (assignTeacherId || workloadQuery.data?.teachers?.[0]?.teacher_id) === t.teacher_id ? '#FFFFFF' : theme.text }}>
                  {t.teacher_name}
                </Text>
              </Pressable>
            ))}
          </View>
          {(roomsQuery.data?.rooms || []).length > 0 && (
            <>
              <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Room (Optional)</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {roomsQuery.data!.rooms.map((r) => (
                  <Pressable
                    key={r.id}
                    onPress={() => setAssignRoomId(assignRoomId === r.id ? '' : r.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: assignRoomId === r.id ? theme.primary : theme.surfaceMuted,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 12, color: assignRoomId === r.id ? '#FFFFFF' : theme.text }}>
                      {r.room_number}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}
        </View>
      </ModalDialog>

      <ModalDialog
        visible={tplModalOpen}
        title="Create Timetable Template"
        onClose={() => setTplModalOpen(false)}
        footer={
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
            <Button title="Cancel" variant="outline" onPress={() => setTplModalOpen(false)} />
            <Button
              title="Save Template"
              loading={busy}
              onPress={async () => {
                if (tplName.trim().length < 2) return;
                await apiRequest('/school/timetable/templates', {
                  method: 'POST',
                  body: JSON.stringify({ name: tplName.trim(), description: tplDesc.trim() || null }),
                });
                setTplModalOpen(false);
                setTplName('');
                setTplDesc('');
                refreshAll();
              }}
            />
          </View>
        }
      >
        <View style={{ gap: 12 }}>
          <Input label="Template Name *" value={tplName} onChangeText={setTplName} />
          <Input label="Description" value={tplDesc} onChangeText={setTplDesc} />
        </View>
      </ModalDialog>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: SPACING.md },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.md,
  },
  breadcrumb: {
    fontSize: 12,
    fontFamily: FONT_FAMILY.medium,
    marginBottom: 4,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  tabBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
});
