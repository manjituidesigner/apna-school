import React, { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileCheck,
  Plus,
  RefreshCw,
  Search,
  Send,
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

type MainTab = 'assignments' | 'missed' | 'reports';
type DetailTab = 'overview' | 'submissions' | 'extensions';

const ASSIGNMENT_TYPES = [
  'ALL',
  'HOMEWORK',
  'CLASSWORK',
  'PRACTICE_WORK',
  'PROJECT_WORK',
  'READING_TASK',
] as const;

function hwTone(status: string): BadgeTone {
  switch (status) {
    case 'PUBLISHED':
    case 'REVIEWED':
    case 'COMPLETED':
      return 'success';
    case 'SUBMITTED':
    case 'RESUBMITTED':
      return 'primary';
    case 'DRAFT':
    case 'LATE_SUBMITTED':
    case 'MISSED_DUE_TO_ABSENCE':
      return 'warning';
    case 'RETURNED_FOR_CORRECTION':
    case 'ARCHIVED':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function HomeworkScreen() {
  const { theme } = useTheme();
  const { isMobile } = useResponsive();
  const { user, hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const isAdmin = user?.userType === 'SCHOOL_SUPER_ADMIN' || user?.userType === 'SUPER_ADMIN';
  const canCreate = isAdmin || hasPermission('assignments.create') || hasPermission('homework:manage');
  const canReview = isAdmin || hasPermission('assignments.submissions.review') || hasPermission('homework:manage');
  const canWaive = isAdmin || hasPermission('assignments.missed-work.waive');
  const canExtend = isAdmin || hasPermission('assignments.deadline.extend');

  const [tab, setTab] = useState<MainTab>('assignments');
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');

  // Create Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [assignType, setAssignType] = useState<'HOMEWORK' | 'CLASSWORK' | 'PRACTICE_WORK' | 'PROJECT_WORK' | 'READING_TASK'>('HOMEWORK');
  const [classId, setClassId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10));
  const [maxMarks, setMaxMarks] = useState('10');
  const [instructions, setInstructions] = useState('');
  const [attachUrl, setAttachUrl] = useState('');
  const [publishNow, setPublishNow] = useState(true);
  const [busy, setBusy] = useState(false);

  // Detail Modal
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>('overview');
  const [subStudentId, setSubStudentId] = useState('');
  const [subText, setSubText] = useState('');
  const [gradeMarks, setGradeMarks] = useState('10');
  const [gradeFeedback, setGradeFeedback] = useState('');
  const [extDate, setExtDate] = useState(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  const [extReason, setExtReason] = useState('');

  // Queries
  const dashQuery = useQuery({
    queryKey: ['assignments-dashboard'],
    queryFn: () => apiRequest<any>('/school/assignments/dashboard'),
  });

  const listQuery = useQuery({
    queryKey: ['assignments-list', searchQuery, typeFilter],
    queryFn: () => {
      const p = new URLSearchParams();
      if (searchQuery.trim()) p.set('q', searchQuery.trim());
      if (typeFilter !== 'ALL') p.set('type', typeFilter);
      const qs = p.toString();
      return apiRequest<{ assignments: any[] }>(`/school/assignments${qs ? `?${qs}` : ''}`);
    },
  });

  const missedQuery = useQuery({
    queryKey: ['assignments-missed-work'],
    enabled: tab === 'missed',
    queryFn: () => apiRequest<{ missedWork: any[] }>('/school/assignments/missed-work'),
  });

  const reportsQuery = useQuery({
    queryKey: ['assignments-class-report'],
    enabled: tab === 'reports',
    queryFn: () => apiRequest<{ report: any[] }>('/school/assignments/reports/class-wise'),
  });

  const classesQuery = useQuery({
    queryKey: ['classes-for-hw'],
    queryFn: () => apiRequest<{ classes: Array<{ id: string; name: string }> }>('/school/classes'),
  });

  const subjectsQuery = useQuery({
    queryKey: ['subjects-for-hw'],
    queryFn: () => apiRequest<{ subjects: Array<{ id: string; name: string }> }>('/school/subjects'),
  });

  const detailQuery = useQuery({
    queryKey: ['assignment-detail', selectedId],
    enabled: Boolean(selectedId),
    queryFn: () => apiRequest<any>(`/school/assignments/${selectedId}`),
  });

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['assignments-dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['assignments-list'] });
    queryClient.invalidateQueries({ queryKey: ['assignments-missed-work'] });
    queryClient.invalidateQueries({ queryKey: ['assignments-class-report'] });
    if (selectedId) queryClient.invalidateQueries({ queryKey: ['assignment-detail', selectedId] });
  };

  const handleCreate = async () => {
    const cid = classId || classesQuery.data?.classes?.[0]?.id;
    const sid = subjectId || subjectsQuery.data?.subjects?.[0]?.id || null;
    if (title.trim().length < 2 || !cid) {
      toast.show('Title and class are required', 'error');
      return;
    }
    setBusy(true);
    try {
      await apiRequest('/school/assignments', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          assignmentType: assignType,
          classId: cid,
          subjectId: sid,
          dueDate,
          maxMarks: maxMarks ? Number(maxMarks) : null,
          instructions: instructions.trim() || null,
          attachmentUrl: attachUrl.trim() || null,
          publishNow,
        }),
      });
      toast.show(publishNow ? 'Assignment published' : 'Draft saved', 'success');
      setCreateOpen(false);
      setTitle('');
      setInstructions('');
      setAttachUrl('');
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Failed to create assignment', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReconcileMissed = async () => {
    setBusy(true);
    try {
      const res = await apiRequest<{ reconciledCount: number }>(
        '/school/assignments/reconcile-missed-work',
        { method: 'POST' }
      );
      toast.show(`Reconciled ${res.reconciledCount} missed work record(s)`, 'success');
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Reconcile failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const columns: TableColumn<any>[] = [
    {
      key: 'title',
      label: 'Assignment',
      render: (a) => (
        <View>
          <Text style={{ fontFamily: FONT_FAMILY.semiBold, fontSize: 13, color: theme.text }}>
            {a.title}
          </Text>
          <Text style={{ fontSize: 11, color: theme.textMuted }}>
            {a.subject_name || 'General'} • {a.class_name}
          </Text>
        </View>
      ),
    },
    {
      key: 'type',
      label: 'Type',
      render: (a) => <Badge label={a.assignment_type.replace('_', ' ')} tone="purple" />,
    },
    {
      key: 'due_date',
      label: 'Due Date',
      render: (a) => (
        <Text style={{ fontSize: 13, color: theme.text }}>{String(a.due_date).slice(0, 10)}</Text>
      ),
    },
    {
      key: 'progress',
      label: 'Submissions',
      render: (a) => (
        <Text style={{ fontSize: 12, color: theme.textMuted }}>
          {a.submitted_count ?? 0} Sub • {a.reviewed_count ?? 0} Rev
        </Text>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (a) => <Badge label={a.status} tone={hwTone(a.status)} />,
    },
    {
      key: 'actions',
      label: 'Open',
      render: (a) => (
        <Button
          title="View"
          variant="outline"
          onPress={() => {
            setDetailTab('overview');
            setSelectedId(a.id);
          }}
        />
      ),
    },
  ];

  const stats = dashQuery.data?.stats;
  const det = detailQuery.data;

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.headerRow, isMobile && { flexDirection: 'column', alignItems: 'flex-start' }]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.breadcrumb, { color: theme.textMuted }]}>
            Dashboard / Academics / Homework & Classwork
          </Text>
          <Text style={[TYPOGRAPHY.pageTitle, { color: theme.text }]}>Homework & Classwork</Text>
          <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted, marginTop: 2 }]}>
            Manage academic tasks, student submissions and learning progress.
          </Text>
        </View>
        {canCreate && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button
              title="Create Classwork"
              variant="secondary"
              icon={<BookOpen size={15} color={theme.primaryDark} />}
              onPress={() => {
                setAssignType('CLASSWORK');
                setCreateOpen(true);
              }}
            />
            <Button
              title="Create Homework"
              variant="primary"
              icon={<Plus size={15} color="#FFFFFF" />}
              onPress={() => {
                setAssignType('HOMEWORK');
                setCreateOpen(true);
              }}
            />
          </View>
        )}
      </View>

      {/* 7 Real KPI StatCards */}
      {dashQuery.isLoading ? (
        <Skeleton height={96} />
      ) : (
        <View style={styles.kpiGrid}>
          <StatCard title="Total Work" value={stats?.totalAssignments ?? 0} icon={<ClipboardList size={18} color={theme.primary} />} tone="primary" />
          <StatCard title="Active Homework" value={stats?.activeHomework ?? 0} icon={<BookOpen size={18} color={theme.purple} />} tone="purple" />
          <StatCard title="Active Classwork" value={stats?.activeClasswork ?? 0} icon={<FileCheck size={18} color={theme.teal} />} tone="teal" />
          <StatCard title="Pending" value={stats?.pendingSubmissions ?? 0} icon={<Clock size={18} color={theme.warning} />} tone="warning" />
          <StatCard title="Submitted" value={stats?.submittedAssignments ?? 0} icon={<Send size={18} color={theme.primary} />} tone="primary" />
          <StatCard title="Overdue" value={stats?.overdueWork ?? 0} icon={<AlertCircle size={18} color={theme.danger} />} tone="danger" />
          <StatCard title="Completed" value={stats?.completedAssignments ?? 0} icon={<CheckCircle2 size={18} color={theme.success} />} tone="success" />
        </View>
      )}

      {/* Main Sub-Tabs */}
      <View style={styles.tabBar}>
        {(
          [
            { key: 'assignments', label: 'Assignments' },
            { key: 'missed', label: 'Missed Work (Absence)' },
            { key: 'reports', label: 'Class Reports' },
          ] as { key: MainTab; label: string }[]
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

      {/* TAB: ASSIGNMENTS */}
      {tab === 'assignments' && (
        <Card style={{ gap: 12 }}>
          <Input
            placeholder="Search homework or classwork..."
            value={searchQuery}
            onChangeText={setSearchQuery}
            leftIcon={<Search size={16} color={theme.textMuted} />}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {ASSIGNMENT_TYPES.map((tp) => (
              <Pressable
                key={tp}
                onPress={() => setTypeFilter(tp)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: typeFilter === tp ? theme.primaryLight : theme.surfaceMuted,
                    borderColor: typeFilter === tp ? theme.primary : theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontFamily: FONT_FAMILY.medium,
                    color: typeFilter === tp ? theme.primaryDark : theme.textMuted,
                  }}
                >
                  {tp.replace('_', ' ')}
                </Text>
              </Pressable>
            ))}
          </View>

          {listQuery.isLoading ? (
            <Skeleton height={200} />
          ) : (listQuery.data?.assignments || []).length === 0 ? (
            <EmptyState
              icon={<ClipboardList size={28} color={theme.textMuted} />}
              title="No assignments yet"
              description="Create homework or classwork for your classes."
            />
          ) : isMobile ? (
            <View style={{ gap: 10 }}>
              {listQuery.data!.assignments.map((a) => (
                <Pressable
                  key={a.id}
                  onPress={() => {
                    setDetailTab('overview');
                    setSelectedId(a.id);
                  }}
                  style={[styles.mobileCard, { borderColor: theme.border }]}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Badge label={a.assignment_type.replace('_', ' ')} tone="purple" />
                    <Badge label={a.status} tone={hwTone(a.status)} />
                  </View>
                  <Text style={{ fontSize: 15, fontFamily: FONT_FAMILY.bold, color: theme.text }}>
                    {a.title}
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>
                    {a.class_name} • Due {String(a.due_date).slice(0, 10)}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <DataTable
              data={listQuery.data!.assignments}
              columns={columns}
              keyExtractor={(item) => item.id}
            />
          )}
        </Card>
      )}

      {/* TAB: MISSED WORK */}
      {tab === 'missed' && (
        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>
                Absent Student Missed Work
              </Text>
              <Text style={{ fontSize: 12, color: theme.textMuted }}>
                Automatically identifies assignments published on days a student was marked Absent.
              </Text>
            </View>
            <Button
              title="Sync from Attendance"
              variant="secondary"
              icon={<RefreshCw size={14} color={theme.primaryDark} />}
              loading={busy}
              onPress={handleReconcileMissed}
            />
          </View>
          {(missedQuery.data?.missedWork || []).length === 0 ? (
            <Text style={{ fontSize: 13, color: theme.textMuted }}>
              No missed work records found.
            </Text>
          ) : (
            missedQuery.data!.missedWork.map((mw: any) => (
              <View key={mw.id} style={[styles.listRow, { borderColor: theme.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                    {mw.student_name} — {mw.assignment_title}
                  </Text>
                  <Text style={{ fontSize: 11, color: theme.textMuted }}>
                    Absent: {String(mw.absence_date).slice(0, 10)} • {mw.class_name}
                  </Text>
                </View>
                <Badge label={mw.status.replace(/_/g, ' ')} tone={hwTone(mw.status)} />
                {canWaive && mw.status !== 'WAIVED_BY_TEACHER' && (
                  <Button
                    title="Waive"
                    variant="outline"
                    onPress={async () => {
                      await apiRequest(
                        `/school/assignments/${mw.assignment_id}/students/${mw.student_id}/waive`,
                        {
                          method: 'POST',
                          body: JSON.stringify({ reason: 'Excused by teacher' }),
                        }
                      );
                      toast.show('Missed work waived', 'success');
                      refreshAll();
                    }}
                  />
                )}
              </View>
            ))
          )}
        </Card>
      )}

      {/* TAB: REPORTS */}
      {tab === 'reports' && (
        <Card style={{ gap: 10 }}>
          <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>
            Class-wise Assignment Report
          </Text>
          {(reportsQuery.data?.report || []).map((r: any) => (
            <View key={r.class_id} style={[styles.listRow, { borderColor: theme.border }]}>
              <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                {r.class_name}
              </Text>
              <Text style={{ fontSize: 12, color: theme.textMuted }}>
                Assigned: {r.total_assignments} • Submitted: {r.submitted_count} • Completed: {r.completed_count}
              </Text>
            </View>
          ))}
        </Card>
      )}

      {/* MODAL: CREATE ASSIGNMENT */}
      <ModalDialog
        visible={createOpen}
        title={`Create ${assignType.replace('_', ' ')}`}
        onClose={() => setCreateOpen(false)}
        footer={
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
            <Button title="Cancel" variant="outline" onPress={() => setCreateOpen(false)} />
            <Button title={publishNow ? 'Publish Now' : 'Save Draft'} loading={busy} onPress={handleCreate} />
          </View>
        }
      >
        <View style={{ gap: 12 }}>
          <Input label="Title *" value={title} onChangeText={setTitle} placeholder="e.g., Chapter 4 Fractions Worksheet" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {ASSIGNMENT_TYPES.filter((t) => t !== 'ALL').map((tp) => (
              <Pressable
                key={tp}
                onPress={() => setAssignType(tp)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: assignType === tp ? theme.primary : theme.surfaceMuted,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 11, color: assignType === tp ? '#FFFFFF' : theme.text }}>
                  {tp.replace('_', ' ')}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Class</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {(classesQuery.data?.classes || []).map((c) => (
              <Pressable
                key={c.id}
                onPress={() => setClassId(c.id)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: (classId || classesQuery.data?.classes?.[0]?.id) === c.id ? theme.primary : theme.surfaceMuted,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 12, color: (classId || classesQuery.data?.classes?.[0]?.id) === c.id ? '#FFFFFF' : theme.text }}>
                  {c.name}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Subject</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {(subjectsQuery.data?.subjects || []).map((s) => (
              <Pressable
                key={s.id}
                onPress={() => setSubjectId(s.id)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: (subjectId || subjectsQuery.data?.subjects?.[0]?.id) === s.id ? theme.primary : theme.surfaceMuted,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 12, color: (subjectId || subjectsQuery.data?.subjects?.[0]?.id) === s.id ? '#FFFFFF' : theme.text }}>
                  {s.name}
                </Text>
              </Pressable>
            ))}
          </View>
          <Input label="Due Date (YYYY-MM-DD) *" value={dueDate} onChangeText={setDueDate} />
          <Input label="Max Marks (optional)" value={maxMarks} onChangeText={setMaxMarks} keyboardType="numeric" />
          <Input label="Instructions" value={instructions} onChangeText={setInstructions} multiline />
          <Input label="Attachment URL (PDF/Image, optional)" value={attachUrl} onChangeText={setAttachUrl} placeholder="https://..." />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ fontSize: 13, color: theme.text }}>Publish Immediately</Text>
            <Switch value={publishNow} onValueChange={setPublishNow} />
          </View>
        </View>
      </ModalDialog>

      {/* MODAL: ASSIGNMENT DETAIL & GRADING */}
      <ModalDialog
        visible={Boolean(selectedId)}
        title={det?.assignment?.title || 'Assignment Details'}
        subtitle={
          det?.assignment
            ? `${det.assignment.class_name} • Due ${String(det.assignment.due_date).slice(0, 10)}`
            : undefined
        }
        onClose={() => setSelectedId(null)}
        maxWidth={680}
      >
        {detailQuery.isLoading || !det?.assignment ? (
          <Skeleton height={200} />
        ) : (
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(['overview', 'submissions', 'extensions'] as DetailTab[]).map((dt) => (
                <Pressable
                  key={dt}
                  onPress={() => setDetailTab(dt)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: detailTab === dt ? theme.primary : theme.surfaceMuted,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      color: detailTab === dt ? '#FFFFFF' : theme.text,
                      textTransform: 'capitalize',
                    }}
                  >
                    {dt}
                  </Text>
                </Pressable>
              ))}
            </View>

            {detailTab === 'overview' && (
              <View style={{ gap: 8 }}>
                <Text style={{ fontSize: 13, color: theme.text }}>
                  Type: {det.assignment.assignment_type} • Status: {det.assignment.status}
                </Text>
                {det.assignment.instructions ? (
                  <Text style={{ fontSize: 13, color: theme.textMuted }}>
                    {det.assignment.instructions}
                  </Text>
                ) : null}
                {det.assignment.status === 'DRAFT' && (
                  <Button
                    title="Publish Assignment"
                    onPress={async () => {
                      await apiRequest(`/school/assignments/${selectedId}/publish`, { method: 'POST' });
                      toast.show('Assignment published', 'success');
                      refreshAll();
                    }}
                  />
                )}
              </View>
            )}

            {detailTab === 'submissions' && (
              <View style={{ gap: 10 }}>
                {(det.submissions || []).map((sub: any) => (
                  <View key={sub.id} style={[styles.subBox, { borderColor: theme.border }]}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                        {sub.student_name} (v{sub.version_number})
                      </Text>
                      <Badge label={sub.status} tone={hwTone(sub.status)} />
                    </View>
                    {sub.text_answer ? (
                      <Text style={{ fontSize: 12, color: theme.textMuted }}>{sub.text_answer}</Text>
                    ) : null}
                    {canReview && sub.status !== 'REVIEWED' && (
                      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                        <Button
                          title="Mark Reviewed"
                          variant="secondary"
                          onPress={async () => {
                            await apiRequest(
                              `/school/assignments/${selectedId}/submissions/${sub.id}/review`,
                              {
                                method: 'POST',
                                body: JSON.stringify({
                                  marksAwarded: Number(gradeMarks || 10),
                                  feedback: gradeFeedback.trim() || 'Well done',
                                  status: 'REVIEWED',
                                }),
                              }
                            );
                            toast.show('Submission graded & reviewed', 'success');
                            refreshAll();
                          }}
                        />
                        <Button
                          title="Return"
                          variant="outline"
                          onPress={async () => {
                            await apiRequest(
                              `/school/assignments/${selectedId}/submissions/${sub.id}/review`,
                              {
                                method: 'POST',
                                body: JSON.stringify({
                                  feedback: gradeFeedback.trim() || 'Please revise and resubmit',
                                  status: 'RETURNED_FOR_CORRECTION',
                                }),
                              }
                            );
                            toast.show('Returned for correction', 'info');
                            refreshAll();
                          }}
                        />
                      </View>
                    )}
                  </View>
                ))}

                {(det.classStudents || []).length > 0 && (
                  <View style={{ gap: 8, marginTop: 6 }}>
                    <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>
                      Record Student Submission
                    </Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {det.classStudents.slice(0, 8).map((st: any) => (
                        <Pressable
                          key={st.id}
                          onPress={() => setSubStudentId(st.id)}
                          style={[
                            styles.chip,
                            {
                              backgroundColor: (subStudentId || det.classStudents[0].id) === st.id ? theme.primary : theme.surfaceMuted,
                              borderColor: theme.border,
                            },
                          ]}
                        >
                          <Text style={{ fontSize: 11, color: (subStudentId || det.classStudents[0].id) === st.id ? '#FFFFFF' : theme.text }}>
                            {st.full_name}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    <Input label="Submission Answer / Notes" value={subText} onChangeText={setSubText} />
                    <Button
                      title="Submit for Student"
                      variant="secondary"
                      onPress={async () => {
                        const sid = subStudentId || det.classStudents[0].id;
                        await apiRequest(`/school/assignments/${selectedId}/submissions/${sid}/submit`, {
                          method: 'POST',
                          body: JSON.stringify({ textAnswer: subText.trim() || 'Submitted in class' }),
                        });
                        setSubText('');
                        toast.show('Submission recorded', 'success');
                        refreshAll();
                      }}
                    />
                  </View>
                )}
              </View>
            )}

            {detailTab === 'extensions' && (
              <View style={{ gap: 10 }}>
                {(det.extensions || []).map((ex: any) => (
                  <View key={ex.id} style={[styles.listRow, { borderColor: theme.border }]}>
                    <Text style={{ fontSize: 13, color: theme.text }}>
                      {ex.student_name} → {String(ex.extended_due_date).slice(0, 10)}
                    </Text>
                    <Text style={{ fontSize: 11, color: theme.textMuted }}>{ex.reason}</Text>
                  </View>
                ))}
                {canExtend && (det.classStudents || []).length > 0 && (
                  <View style={{ gap: 8 }}>
                    <Input label="Extended Due Date (YYYY-MM-DD)" value={extDate} onChangeText={setExtDate} />
                    <Input label="Reason *" value={extReason} onChangeText={setExtReason} />
                    <Button
                      title="Extend Student Deadline"
                      variant="secondary"
                      onPress={async () => {
                        const sid = subStudentId || det.classStudents[0].id;
                        if (extReason.trim().length < 3) return;
                        await apiRequest(`/school/assignments/${selectedId}/students/${sid}/extend-deadline`, {
                          method: 'POST',
                          body: JSON.stringify({ extendedDueDate: extDate, reason: extReason.trim() }),
                        });
                        setExtReason('');
                        toast.show('Deadline extended for student', 'success');
                        refreshAll();
                      }}
                    />
                  </View>
                )}
              </View>
            )}
          </View>
        )}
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
  mobileCard: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: 12,
    gap: 4,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  subBox: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: 10,
    gap: 6,
  },
});
