import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  Play,
  Plus,
  Sparkles,
  Trophy,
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

type MainTab = 'exams' | 'grading' | 'reeval';
type ExamDetailTab = 'schedule' | 'marks' | 'results';

const EXAM_TYPES = ['UNIT_TEST', 'MID_TERM', 'HALF_YEARLY', 'ANNUAL', 'PRACTICAL', 'SUPPLEMENTARY'] as const;

function examTone(status: string): BadgeTone {
  switch (status) {
    case 'RESULTS_PUBLISHED':
    case 'PASS':
    case 'APPROVED':
    case 'PUBLISHED':
      return 'success';
    case 'SCHEDULED':
    case 'ONGOING':
      return 'primary';
    case 'DRAFT':
    case 'PENDING':
      return 'warning';
    case 'FAIL':
    case 'REJECTED':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function ExaminationsScreen() {
  const { theme } = useTheme();
  const { isMobile } = useResponsive();
  const { user, hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const isAdmin = user?.userType === 'SCHOOL_SUPER_ADMIN' || user?.userType === 'SUPER_ADMIN';
  const canCreate = isAdmin || hasPermission('examinations.create');
  const canSchedule = isAdmin || hasPermission('examinations.schedule.manage');
  const canMarks = isAdmin || hasPermission('examinations.marks.enter');
  const canCalc = isAdmin || hasPermission('examinations.results.calculate');
  const canPublish = isAdmin || hasPermission('examinations.results.publish');
  const canConfig = isAdmin || hasPermission('examinations.configuration.manage');

  const [tab, setTab] = useState<MainTab>('exams');

  // Create Exam Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [examName, setExamName] = useState('');
  const [examType, setExamType] = useState<(typeof EXAM_TYPES)[number]>('MID_TERM');
  const [sessionId, setSessionId] = useState('');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10));
  const [rankPolicy, setRankPolicy] = useState<'COMPETITION' | 'DENSE' | 'NONE'>('COMPETITION');

  // Grading Scheme Modal
  const [gsOpen, setGsOpen] = useState(false);
  const [gsName, setGsName] = useState('');

  // Exam Detail Modal
  const [selectedExamId, setSelectedExamId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<ExamDetailTab>('schedule');
  const [schedClassId, setSchedClassId] = useState('');
  const [schedSubjectId, setSchedSubjectId] = useState('');
  const [schedDate, setSchedDate] = useState(new Date().toISOString().slice(0, 10));
  const [schedStart, setSchedStart] = useState('09:00');
  const [schedEnd, setSchedEnd] = useState('12:00');
  const [schedMax, setSchedMax] = useState('100');
  const [schedPass, setSchedPass] = useState('33');

  // Marks Entry
  const [activeScheduleId, setActiveScheduleId] = useState('');
  const [marksDraft, setMarksDraft] = useState<Record<string, string>>({});

  // Report Card Preview Modal
  const [rcStudentId, setRcStudentId] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  // Queries
  const dashQuery = useQuery({
    queryKey: ['exams-dashboard'],
    queryFn: () => apiRequest<any>('/school/examinations/dashboard'),
  });

  const examsQuery = useQuery({
    queryKey: ['exams-list'],
    queryFn: () => apiRequest<{ examinations: any[] }>('/school/examinations'),
  });

  const gsQuery = useQuery({
    queryKey: ['exams-grading-schemes'],
    enabled: tab === 'grading',
    queryFn: () => apiRequest<{ gradingSchemes: any[] }>('/school/examinations/grading-schemes'),
  });

  const reevalQuery = useQuery({
    queryKey: ['exams-reevaluations'],
    enabled: tab === 'reeval',
    queryFn: () => apiRequest<{ requests: any[] }>('/school/examinations/re-evaluations'),
  });

  const sessionsQuery = useQuery({
    queryKey: ['sessions-for-exams'],
    queryFn: () => apiRequest<{ sessions: Array<{ id: string; name: string }> }>('/school/academic-sessions'),
  });

  const classesQuery = useQuery({
    queryKey: ['classes-for-exams'],
    queryFn: () => apiRequest<{ classes: Array<{ id: string; name: string }> }>('/school/classes'),
  });

  const subjectsQuery = useQuery({
    queryKey: ['subjects-for-exams'],
    queryFn: () => apiRequest<{ subjects: Array<{ id: string; name: string }> }>('/school/subjects'),
  });

  const detailQuery = useQuery({
    queryKey: ['exam-detail', selectedExamId],
    enabled: Boolean(selectedExamId),
    queryFn: () => apiRequest<any>(`/school/examinations/${selectedExamId}`),
  });

  const marksQuery = useQuery({
    queryKey: ['exam-marks', selectedExamId, activeScheduleId],
    enabled: Boolean(selectedExamId && activeScheduleId && detailTab === 'marks'),
    queryFn: () =>
      apiRequest<any>(`/school/examinations/${selectedExamId}/marks?scheduleId=${activeScheduleId}`),
  });

  const rcQuery = useQuery({
    queryKey: ['exam-report-card', selectedExamId, rcStudentId],
    enabled: Boolean(selectedExamId && rcStudentId),
    queryFn: () =>
      apiRequest<any>(`/school/examinations/${selectedExamId}/results/student/${rcStudentId}`),
  });

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['exams-dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['exams-list'] });
    queryClient.invalidateQueries({ queryKey: ['exams-grading-schemes'] });
    if (selectedExamId) queryClient.invalidateQueries({ queryKey: ['exam-detail', selectedExamId] });
    if (activeScheduleId) queryClient.invalidateQueries({ queryKey: ['exam-marks'] });
  };

  const handleCreateExam = async () => {
    const sid = sessionId || sessionsQuery.data?.sessions?.[0]?.id;
    if (examName.trim().length < 2 || !sid) {
      toast.show('Examination name and academic session are required', 'error');
      return;
    }
    setBusy(true);
    try {
      await apiRequest('/school/examinations', {
        method: 'POST',
        body: JSON.stringify({
          name: examName.trim(),
          academicSessionId: sid,
          examType,
          startDate,
          endDate,
          rankingPolicy: rankPolicy,
        }),
      });
      toast.show('Examination created', 'success');
      setCreateOpen(false);
      setExamName('');
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Failed to create examination', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddSchedule = async () => {
    const cid = schedClassId || classesQuery.data?.classes?.[0]?.id;
    const subId = schedSubjectId || subjectsQuery.data?.subjects?.[0]?.id;
    if (!selectedExamId || !cid || !subId) {
      toast.show('Select class and subject', 'error');
      return;
    }
    setBusy(true);
    try {
      await apiRequest(`/school/examinations/${selectedExamId}/schedule`, {
        method: 'POST',
        body: JSON.stringify({
          classId: cid,
          subjectId: subId,
          examDate: schedDate,
          startTime: schedStart,
          endTime: schedEnd,
          maxMarks: Number(schedMax || 100),
          passingMarks: Number(schedPass || 33),
        }),
      });
      toast.show('Exam subject scheduled', 'success');
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Scheduling conflict or error', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveMarks = async (submitNow: boolean) => {
    const students = marksQuery.data?.students || [];
    if (!selectedExamId || !activeScheduleId || students.length === 0) return;
    setBusy(true);
    try {
      const entries = students.map((s: any) => ({
        studentId: s.student_id,
        marksObtained: Number(marksDraft[s.student_id] ?? s.marks_obtained ?? 0),
        resultStatus: 'APPEARED',
      }));
      await apiRequest(`/school/examinations/${selectedExamId}/marks`, {
        method: 'POST',
        body: JSON.stringify({ scheduleId: activeScheduleId, entries, submitNow }),
      });
      toast.show(submitNow ? 'Marks submitted' : 'Draft marks saved', 'success');
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Failed to save marks', 'error');
    } finally {
      setBusy(false);
    }
  };

  const stats = dashQuery.data?.stats;
  const det = detailQuery.data;

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.headerRow, isMobile && { flexDirection: 'column', alignItems: 'flex-start' }]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.breadcrumb, { color: theme.textMuted }]}>
            Dashboard / Academics / Examination & Assessment
          </Text>
          <Text style={[TYPOGRAPHY.pageTitle, { color: theme.text }]}>
            Examination & Assessment
          </Text>
          <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted, marginTop: 2 }]}>
            Manage examinations, marks, grading, results and student performance.
          </Text>
        </View>
        {canCreate && (
          <Button
            title="Create Examination"
            variant="primary"
            icon={<Plus size={15} color="#FFFFFF" />}
            onPress={() => setCreateOpen(true)}
          />
        )}
      </View>

      {/* 7 Real KPI StatCards */}
      {dashQuery.isLoading ? (
        <Skeleton height={96} />
      ) : (
        <View style={styles.kpiGrid}>
          <StatCard title="Total Exams" value={stats?.totalExaminations ?? 0} icon={<Award size={18} color={theme.primary} />} tone="primary" />
          <StatCard title="Upcoming" value={stats?.upcomingExaminations ?? 0} icon={<Calendar size={18} color={theme.purple} />} tone="purple" />
          <StatCard title="Ongoing" value={stats?.ongoingExaminations ?? 0} icon={<Clock size={18} color={theme.warning} />} tone="warning" />
          <StatCard title="Completed" value={stats?.completedExaminations ?? 0} icon={<CheckCircle2 size={18} color={theme.success} />} tone="success" />
          <StatCard title="Marks Pending" value={stats?.marksEntryPending ?? 0} icon={<ClipboardList size={18} color={theme.danger} />} tone="danger" />
          <StatCard title="Results Pending" value={stats?.resultsPending ?? 0} icon={<FileText size={18} color={theme.teal} />} tone="teal" />
          <StatCard title="Published" value={stats?.publishedResults ?? 0} icon={<Trophy size={18} color={theme.success} />} tone="success" />
        </View>
      )}

      {/* Sub-Tabs */}
      <View style={styles.tabBar}>
        {(
          [
            { key: 'exams', label: 'Examinations' },
            { key: 'grading', label: 'Grading Schemes' },
            { key: 'reeval', label: 'Re-evaluations' },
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

      {/* TAB 1: EXAMINATIONS */}
      {tab === 'exams' && (
        <Card style={{ gap: 10 }}>
          {(examsQuery.data?.examinations || []).length === 0 ? (
            <EmptyState
              icon={<Award size={28} color={theme.textMuted} />}
              title="No examinations created"
              description="Create your first Unit Test, Mid-Term or Annual examination."
              actionLabel={canCreate ? 'Create Examination' : undefined}
              onAction={canCreate ? () => setCreateOpen(true) : undefined}
            />
          ) : (
            examsQuery.data!.examinations.map((ex) => (
              <View key={ex.id} style={[styles.listRow, { borderColor: theme.border }]}>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <Text style={{ fontSize: 14, fontFamily: FONT_FAMILY.bold, color: theme.text }}>
                      {ex.name}
                    </Text>
                    <Badge label={ex.status.replace(/_/g, ' ')} tone={examTone(ex.status)} />
                  </View>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>
                    {ex.exam_type} • {ex.session_name} • {String(ex.start_date).slice(0, 10)} →{' '}
                    {String(ex.end_date).slice(0, 10)} • {ex.schedules_count} Scheduled Subject(s)
                  </Text>
                </View>
                <Button
                  title="Manage"
                  variant="outline"
                  onPress={() => {
                    setDetailTab('schedule');
                    setSelectedExamId(ex.id);
                  }}
                />
              </View>
            ))
          )}
        </Card>
      )}

      {/* TAB 2: GRADING SCHEMES */}
      {tab === 'grading' && (
        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>Grading Schemes</Text>
            {canConfig && (
              <Button title="Add Scheme" icon={<Plus size={15} color="#FFFFFF" />} onPress={() => setGsOpen(true)} />
            )}
          </View>
          {(gsQuery.data?.gradingSchemes || []).length === 0 ? (
            <Text style={{ fontSize: 13, color: theme.textMuted }}>
              Default percentage-based grading (A+ to F) is active. Create a custom scheme anytime.
            </Text>
          ) : (
            gsQuery.data!.gradingSchemes.map((gs) => (
              <View key={gs.id} style={[styles.listRow, { borderColor: theme.border }]}>
                <View>
                  <Text style={{ fontSize: 14, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                    {gs.name}
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>
                    {gs.grading_method} • v{gs.version_number}
                  </Text>
                </View>
                <Badge label={gs.is_default ? 'Default' : 'Custom'} tone="primary" />
              </View>
            ))
          )}
        </Card>
      )}

      {/* TAB 3: RE-EVALUATIONS */}
      {tab === 'reeval' && (
        <Card style={{ gap: 10 }}>
          <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>Re-evaluation Requests</Text>
          {(reevalQuery.data?.requests || []).length === 0 ? (
            <Text style={{ fontSize: 13, color: theme.textMuted }}>
              No re-evaluation requests recorded.
            </Text>
          ) : (
            reevalQuery.data!.requests.map((r) => (
              <View key={r.id} style={[styles.listRow, { borderColor: theme.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                    {r.student_name} — {r.exam_name}
                  </Text>
                  <Text style={{ fontSize: 11, color: theme.textMuted }}>
                    Original: {r.original_marks} • {r.reason}
                  </Text>
                </View>
                <Badge label={r.status} tone={examTone(r.status)} />
              </View>
            ))
          )}
        </Card>
      )}

      {/* MODAL: CREATE EXAM */}
      <ModalDialog
        visible={createOpen}
        title="Create Examination"
        onClose={() => setCreateOpen(false)}
        footer={
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
            <Button title="Cancel" variant="outline" onPress={() => setCreateOpen(false)} />
            <Button title="Create" loading={busy} onPress={handleCreateExam} />
          </View>
        }
      >
        <View style={{ gap: 12 }}>
          <Input label="Examination Name *" value={examName} onChangeText={setExamName} placeholder="e.g., Mid-Term Examination 2026" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {EXAM_TYPES.map((tp) => (
              <Pressable
                key={tp}
                onPress={() => setExamType(tp)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: examType === tp ? theme.primary : theme.surfaceMuted,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 11, color: examType === tp ? '#FFFFFF' : theme.text }}>
                  {tp.replace('_', ' ')}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {(sessionsQuery.data?.sessions || []).map((s) => (
              <Pressable
                key={s.id}
                onPress={() => setSessionId(s.id)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: (sessionId || sessionsQuery.data?.sessions?.[0]?.id) === s.id ? theme.primary : theme.surfaceMuted,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 12, color: (sessionId || sessionsQuery.data?.sessions?.[0]?.id) === s.id ? '#FFFFFF' : theme.text }}>
                  {s.name}
                </Text>
              </Pressable>
            ))}
          </View>
          <Input label="Start Date (YYYY-MM-DD)" value={startDate} onChangeText={setStartDate} />
          <Input label="End Date (YYYY-MM-DD)" value={endDate} onChangeText={setEndDate} />
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {(['COMPETITION', 'DENSE', 'NONE'] as const).map((rp) => (
              <Pressable
                key={rp}
                onPress={() => setRankPolicy(rp)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: rankPolicy === rp ? theme.primary : theme.surfaceMuted,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 11, color: rankPolicy === rp ? '#FFFFFF' : theme.text }}>
                  Rank: {rp}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </ModalDialog>

      {/* MODAL: EXAM DETAIL (SCHEDULE, MARKS ENTRY, RESULTS & REPORT CARDS) */}
      <ModalDialog
        visible={Boolean(selectedExamId)}
        title={det?.examination?.name || 'Examination Workspace'}
        subtitle={det?.examination ? `${det.examination.exam_type} • ${det.examination.status}` : undefined}
        onClose={() => setSelectedExamId(null)}
        maxWidth={720}
      >
        {detailQuery.isLoading || !det?.examination ? (
          <Skeleton height={220} />
        ) : (
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(['schedule', 'marks', 'results'] as ExamDetailTab[]).map((dt) => (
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

            {/* SCHEDULE TAB */}
            {detailTab === 'schedule' && (
              <View style={{ gap: 10 }}>
                {(det.schedules || []).map((sc: any) => (
                  <View key={sc.id} style={[styles.listRow, { borderColor: theme.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                        {sc.class_name} — {sc.subject_name}
                      </Text>
                      <Text style={{ fontSize: 11, color: theme.textMuted }}>
                        {String(sc.exam_date).slice(0, 10)} ({sc.start_time} - {sc.end_time}) • Max: {sc.max_marks} / Pass: {sc.passing_marks}
                      </Text>
                    </View>
                    <Button
                      title="Enter Marks"
                      variant="outline"
                      onPress={() => {
                        setActiveScheduleId(sc.id);
                        setDetailTab('marks');
                      }}
                    />
                  </View>
                ))}

                {canSchedule && (
                  <View style={[styles.subBox, { borderColor: theme.border }]}>
                    <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Add Subject Schedule</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                      {(classesQuery.data?.classes || []).map((c) => (
                        <Pressable
                          key={c.id}
                          onPress={() => setSchedClassId(c.id)}
                          style={[
                            styles.chip,
                            {
                              backgroundColor: (schedClassId || classesQuery.data?.classes?.[0]?.id) === c.id ? theme.primary : theme.surfaceMuted,
                              borderColor: theme.border,
                            },
                          ]}
                        >
                          <Text style={{ fontSize: 11, color: (schedClassId || classesQuery.data?.classes?.[0]?.id) === c.id ? '#FFFFFF' : theme.text }}>
                            {c.name}
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                      {(subjectsQuery.data?.subjects || []).map((s) => (
                        <Pressable
                          key={s.id}
                          onPress={() => setSchedSubjectId(s.id)}
                          style={[
                            styles.chip,
                            {
                              backgroundColor: (schedSubjectId || subjectsQuery.data?.subjects?.[0]?.id) === s.id ? theme.primary : theme.surfaceMuted,
                              borderColor: theme.border,
                            },
                          ]}
                        >
                          <Text style={{ fontSize: 11, color: (schedSubjectId || subjectsQuery.data?.subjects?.[0]?.id) === s.id ? '#FFFFFF' : theme.text }}>
                            {s.name}
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                    <Input label="Exam Date (YYYY-MM-DD)" value={schedDate} onChangeText={setSchedDate} />
                    <Input label="Start Time (HH:mm)" value={schedStart} onChangeText={setSchedStart} />
                    <Input label="End Time (HH:mm)" value={schedEnd} onChangeText={setSchedEnd} />
                    <Input label="Max Marks" value={schedMax} onChangeText={setSchedMax} keyboardType="numeric" />
                    <Input label="Passing Marks" value={schedPass} onChangeText={setSchedPass} keyboardType="numeric" />
                    <Button title="Add to Schedule" variant="secondary" loading={busy} onPress={handleAddSchedule} />
                  </View>
                )}
              </View>
            )}

            {/* MARKS ENTRY TAB */}
            {detailTab === 'marks' && (
              <View style={{ gap: 10 }}>
                {!activeScheduleId ? (
                  <Text style={{ fontSize: 13, color: theme.textMuted }}>
                    Select a scheduled subject from the Schedule tab to enter marks.
                  </Text>
                ) : marksQuery.isLoading ? (
                  <Skeleton height={160} />
                ) : (
                  <>
                    {(marksQuery.data?.students || []).map((st: any) => (
                      <View key={st.student_id} style={[styles.listRow, { borderColor: theme.border }]}>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                            {st.full_name} ({st.admission_no})
                          </Text>
                          <Text style={{ fontSize: 11, color: theme.textMuted }}>
                            Status: {st.verification_status || 'UNENTERED'}
                          </Text>
                        </View>
                        <View style={{ width: 90 }}>
                          <Input
                            value={
                              marksDraft[st.student_id] !== undefined
                                ? marksDraft[st.student_id]
                                : st.marks_obtained != null
                                  ? String(st.marks_obtained)
                                  : ''
                            }
                            onChangeText={(v) =>
                              setMarksDraft((prev) => ({ ...prev, [st.student_id]: v }))
                            }
                            placeholder={`/${marksQuery.data?.schedule?.max_marks || 100}`}
                            keyboardType="numeric"
                          />
                        </View>
                      </View>
                    ))}
                    {canMarks && (marksQuery.data?.students || []).length > 0 && (
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <Button title="Save Draft" variant="outline" loading={busy} onPress={() => handleSaveMarks(false)} />
                        <Button title="Submit Marks" variant="primary" loading={busy} onPress={() => handleSaveMarks(true)} />
                      </View>
                    )}
                  </>
                )}
              </View>
            )}

            {/* RESULTS & REPORT CARD TAB */}
            {detailTab === 'results' && (
              <View style={{ gap: 10 }}>
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  {canCalc && (
                    <Button
                      title="Calculate Results"
                      variant="secondary"
                      icon={<Sparkles size={14} color={theme.primaryDark} />}
                      loading={busy}
                      onPress={async () => {
                        setBusy(true);
                        try {
                          const res = await apiRequest<any>(
                            `/school/examinations/${selectedExamId}/results/calculate`,
                            { method: 'POST' }
                          );
                          toast.show(`Calculated ${res.calculatedCount} student result(s)`, 'success');
                          refreshAll();
                        } finally {
                          setBusy(false);
                        }
                      }}
                    />
                  )}
                  {canPublish && (
                    <Button
                      title="Publish Results"
                      variant="primary"
                      icon={<Play size={14} color="#FFFFFF" />}
                      loading={busy}
                      onPress={async () => {
                        setBusy(true);
                        try {
                          await apiRequest(`/school/examinations/${selectedExamId}/results/publish`, {
                            method: 'POST',
                          });
                          toast.show('Results published!', 'success');
                          refreshAll();
                        } finally {
                          setBusy(false);
                        }
                      }}
                    />
                  )}
                </View>

                {(det.results || []).map((r: any) => (
                  <View key={r.id} style={[styles.listRow, { borderColor: theme.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                        {r.student_name} ({r.admission_no})
                      </Text>
                      <Text style={{ fontSize: 12, color: theme.textMuted }}>
                        {r.total_obtained}/{r.total_max} ({r.percentage}%) • Grade: {r.overall_grade}
                        {r.class_rank ? ` • Rank #${r.class_rank}` : ''}
                      </Text>
                    </View>
                    <Badge label={r.result_status} tone={examTone(r.result_status)} />
                    <Button
                      title="Report Card"
                      variant="outline"
                      onPress={() => setRcStudentId(r.student_id)}
                    />
                  </View>
                ))}
              </View>
            )}
          </View>
        )}
      </ModalDialog>

      {/* MODAL: REPORT CARD PREVIEW */}
      <ModalDialog
        visible={Boolean(rcStudentId)}
        title="Student Report Card"
        onClose={() => setRcStudentId(null)}
        maxWidth={600}
      >
        {rcQuery.isLoading || !rcQuery.data?.overall ? (
          <Skeleton height={180} />
        ) : (
          <View style={{ gap: 10 }}>
            <Text style={{ fontSize: 15, fontFamily: FONT_FAMILY.bold, color: theme.text }}>
              {rcQuery.data.student?.full_name} ({rcQuery.data.student?.admission_no})
            </Text>
            <Text style={{ fontSize: 12, color: theme.textMuted }}>
              {rcQuery.data.overall.exam_name} • {rcQuery.data.overall.session_name}
            </Text>
            {(rcQuery.data.subjects || []).map((s: any) => (
              <View key={s.id} style={[styles.listRow, { borderColor: theme.border }]}>
                <Text style={{ fontSize: 13, color: theme.text }}>{s.subject_name}</Text>
                <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                  {s.result_status === 'ABSENT' ? 'ABSENT' : `${s.marks_obtained} / ${s.max_marks}`}
                </Text>
              </View>
            ))}
            <View style={[styles.subBox, { borderColor: theme.primary }]}>
              <Text style={{ fontSize: 14, fontFamily: FONT_FAMILY.bold, color: theme.primary }}>
                Total: {rcQuery.data.overall.total_obtained} / {rcQuery.data.overall.total_max} (
                {rcQuery.data.overall.percentage}%) • Grade: {rcQuery.data.overall.overall_grade} •{' '}
                {rcQuery.data.overall.result_status}
              </Text>
            </View>
          </View>
        )}
      </ModalDialog>

      {/* MODAL: ADD GRADING SCHEME */}
      <ModalDialog
        visible={gsOpen}
        title="Add Grading Scheme"
        onClose={() => setGsOpen(false)}
        footer={
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
            <Button title="Cancel" variant="outline" onPress={() => setGsOpen(false)} />
            <Button
              title="Save Scheme"
              onPress={async () => {
                if (gsName.trim().length < 2) return;
                await apiRequest('/school/examinations/grading-schemes', {
                  method: 'POST',
                  body: JSON.stringify({ name: gsName.trim(), isDefault: true }),
                });
                setGsOpen(false);
                setGsName('');
                toast.show('Grading scheme saved', 'success');
                refreshAll();
              }}
            />
          </View>
        }
      >
        <Input label="Scheme Name *" value={gsName} onChangeText={setGsName} placeholder="e.g., CBSE 2026 Grading" />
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
  subBox: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: 10,
    gap: 8,
  },
});
