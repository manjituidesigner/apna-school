import React, { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Download,
  Lock,
  Plus,
  Unlock,
  UserCheck,
  Users,
  UserX,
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

type SubTab = 'overview' | 'mark' | 'register' | 'leaves' | 'corrections';
type AttStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'HALF_DAY' | 'ON_LEAVE';

const ATT_STATUSES: AttStatus[] = ['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'ON_LEAVE'];

function attTone(status: string): BadgeTone {
  switch (status) {
    case 'PRESENT':
    case 'APPROVED':
      return 'success';
    case 'LATE':
    case 'HALF_DAY':
    case 'PENDING':
      return 'warning';
    case 'ON_LEAVE':
      return 'purple';
    case 'ABSENT':
    case 'REJECTED':
    case 'LOCKED':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function AttendanceScreen() {
  const { theme } = useTheme();
  const { isMobile } = useResponsive();
  const { user, hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const isAdmin = user?.userType === 'SCHOOL_SUPER_ADMIN' || user?.userType === 'SUPER_ADMIN';
  const canMark = isAdmin || hasPermission('attendance.daily.mark');
  const canLeaveApprove = isAdmin || hasPermission('attendance.leave.approve');
  const canCorrApprove = isAdmin || hasPermission('attendance.correction.approve');
  const canLock = isAdmin || hasPermission('attendance.lock');
  const canUnlock = isAdmin || hasPermission('attendance.unlock');

  const [tab, setTab] = useState<SubTab>('overview');
  const [dateStr, setDateStr] = useState(new Date().toISOString().slice(0, 10));
  const [selectedClassId, setSelectedClassId] = useState('');
  const [draftStatuses, setDraftStatuses] = useState<Record<string, AttStatus>>({});
  const [confirmAllAbsent, setConfirmAllAbsent] = useState(false);

  // Leave Modal
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveStudentId, setLeaveStudentId] = useState('');
  const [leaveStart, setLeaveStart] = useState(new Date().toISOString().slice(0, 10));
  const [leaveEnd, setLeaveEnd] = useState(new Date().toISOString().slice(0, 10));
  const [leaveReason, setLeaveReason] = useState('');

  // Unlock Modal
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [unlockReason, setUnlockReason] = useState('');

  const [busy, setBusy] = useState(false);

  const dashQuery = useQuery({
    queryKey: ['attendance-dashboard', dateStr],
    queryFn: () => apiRequest<any>(`/school/attendance/dashboard?date=${dateStr}`),
  });

  const classesQuery = useQuery({
    queryKey: ['classes-for-attendance'],
    queryFn: () => apiRequest<{ classes: Array<{ id: string; name: string }> }>('/school/classes'),
  });

  useEffect(() => {
    if (!selectedClassId && classesQuery.data?.classes?.length) {
      setSelectedClassId(classesQuery.data.classes[0].id);
    }
  }, [classesQuery.data, selectedClassId]);

  const dailyStudentsQuery = useQuery({
    queryKey: ['attendance-daily-students', selectedClassId, dateStr],
    enabled: Boolean(selectedClassId) && tab === 'mark',
    queryFn: () =>
      apiRequest<any>(`/school/attendance/daily/students?classId=${selectedClassId}&date=${dateStr}`),
  });

  useEffect(() => {
    if (dailyStudentsQuery.data?.students) {
      const next: Record<string, AttStatus> = {};
      for (const s of dailyStudentsQuery.data.students) {
        if (s.attendance_status) next[s.student_id] = s.attendance_status;
      }
      setDraftStatuses(next);
    }
  }, [dailyStudentsQuery.data]);

  const registerQuery = useQuery({
    queryKey: ['attendance-register-daily', dateStr, selectedClassId],
    enabled: tab === 'register',
    queryFn: () =>
      apiRequest<any>(
        `/school/attendance/register/daily?date=${dateStr}${
          selectedClassId ? `&classId=${selectedClassId}` : ''
        }`
      ),
  });

  const leavesQuery = useQuery({
    queryKey: ['attendance-leaves'],
    enabled: tab === 'leaves',
    queryFn: () => apiRequest<{ leaves: any[] }>('/school/attendance/leaves'),
  });

  const correctionsQuery = useQuery({
    queryKey: ['attendance-corrections'],
    enabled: tab === 'corrections',
    queryFn: () => apiRequest<{ corrections: any[] }>('/school/attendance/corrections'),
  });

  const studentsPickQuery = useQuery({
    queryKey: ['students-for-leave'],
    enabled: leaveOpen,
    queryFn: () => apiRequest<{ students: any[] }>('/school/students?limit=30'),
  });

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['attendance-dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['attendance-daily-students'] });
    queryClient.invalidateQueries({ queryKey: ['attendance-register-daily'] });
    queryClient.invalidateQueries({ queryKey: ['attendance-leaves'] });
    queryClient.invalidateQueries({ queryKey: ['attendance-corrections'] });
  };

  const handleSubmitAttendance = async () => {
    const students = dailyStudentsQuery.data?.students || [];
    if (students.length === 0) return;
    const records = students
      .filter((s: any) => draftStatuses[s.student_id])
      .map((s: any) => ({ studentId: s.student_id, status: draftStatuses[s.student_id] }));
    if (records.length < students.length) {
      toast.show('Please mark all students before submitting', 'error');
      return;
    }
    setBusy(true);
    try {
      await apiRequest('/school/attendance/daily/mark', {
        method: 'POST',
        body: JSON.stringify({
          classId: selectedClassId,
          date: dateStr,
          idempotencyKey: `${selectedClassId}-${dateStr}`,
          records,
        }),
      });
      toast.show('Daily attendance submitted successfully', 'success');
      refreshAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Submission failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    const rows = registerQuery.data?.records || [];
    const header = 'Date,AdmissionNo,StudentName,Class,Status,MarkedBy';
    const body = rows.map(
      (r: any) =>
        `${String(r.attendance_date).slice(0, 10)},${r.admission_no},"${r.full_name}","${r.class_name}",${r.status},"${r.marked_by_name || ''}"`
    );
    const csv = [header, ...body].join('\n');
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `attendance-${dateStr}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    }
    toast.show(`Exported ${rows.length} attendance records`, 'success');
  };

  const stats = dashQuery.data?.stats;
  const studentsList = dailyStudentsQuery.data?.students || [];
  const currentSessionId = studentsList[0]?.session_id;
  const isLocked = Boolean(studentsList[0]?.is_locked);

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.headerRow, isMobile && { flexDirection: 'column', alignItems: 'flex-start' }]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.breadcrumb, { color: theme.textMuted }]}>
            Dashboard / Academics / Student Attendance
          </Text>
          <Text style={[TYPOGRAPHY.pageTitle, { color: theme.text }]}>Student Attendance</Text>
          <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted, marginTop: 2 }]}>
            Monitor daily attendance, absences, late arrivals and attendance trends.
          </Text>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Button
            title="Export CSV"
            variant="outline"
            icon={<Download size={15} color={theme.text} />}
            onPress={handleExportCsv}
          />
          {canMark && (
            <Button
              title="Mark Attendance"
              variant="primary"
              icon={<CalendarCheck size={15} color="#FFFFFF" />}
              onPress={() => setTab('mark')}
            />
          )}
        </View>
      </View>

      {/* 6 Real KPI StatCards */}
      {dashQuery.isLoading ? (
        <Skeleton height={96} />
      ) : (
        <View style={styles.kpiGrid}>
          <StatCard title="Total Enrolled" value={stats?.totalEnrolled ?? 0} icon={<Users size={18} color={theme.primary} />} tone="primary" />
          <StatCard title="Present Today" value={stats?.presentToday ?? 0} icon={<UserCheck size={18} color={theme.success} />} tone="success" />
          <StatCard title="Absent Today" value={stats?.absentToday ?? 0} icon={<UserX size={18} color={theme.danger} />} tone="danger" />
          <StatCard title="Late Arrivals" value={stats?.lateToday ?? 0} icon={<Clock size={18} color={theme.warning} />} tone="warning" />
          <StatCard title="On Leave" value={stats?.onLeaveToday ?? 0} icon={<AlertCircle size={18} color={theme.purple} />} tone="purple" />
          <StatCard title="Attendance %" value={`${stats?.attendancePercentage ?? 0}%`} icon={<CheckCircle2 size={18} color={theme.teal} />} tone="teal" />
        </View>
      )}

      {/* Sub-Tabs */}
      <View style={styles.tabBar}>
        {(
          [
            { key: 'overview', label: 'Overview' },
            { key: 'mark', label: 'Mark Daily' },
            { key: 'register', label: 'Register' },
            { key: 'leaves', label: 'Leave Requests' },
            { key: 'corrections', label: 'Corrections' },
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

      {/* TAB: OVERVIEW */}
      {tab === 'overview' && (
        <View style={{ gap: SPACING.md }}>
          <Card style={{ gap: 10 }}>
            <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>
              Pending Daily Attendance ({dateStr})
            </Text>
            {(dashQuery.data?.pendingClasses || []).length === 0 ? (
              <Text style={{ fontSize: 13, color: theme.success }}>
                All classes have submitted attendance for {dateStr}.
              </Text>
            ) : (
              dashQuery.data!.pendingClasses.map((c: any) => (
                <View key={c.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                    {c.name}
                  </Text>
                  <Button
                    title="Mark Now"
                    variant="outline"
                    onPress={() => {
                      setSelectedClassId(c.id);
                      setTab('mark');
                    }}
                  />
                </View>
              ))
            )}
          </Card>

          <Card style={{ gap: 10 }}>
            <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>
              Class-wise Summary
            </Text>
            {(dashQuery.data?.classSummary || []).map((row: any) => (
              <View key={row.class_id} style={[styles.listRow, { borderColor: theme.border }]}>
                <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.medium, color: theme.text }}>
                  {row.class_name}
                </Text>
                <Text style={{ fontSize: 12, color: theme.textMuted }}>
                  Present: {row.present_count} • Absent: {row.absent_count}
                </Text>
              </View>
            ))}
          </Card>
        </View>
      )}

      {/* TAB: MARK DAILY */}
      {tab === 'mark' && (
        <Card style={{ gap: 12 }}>
          <Input label="Attendance Date (YYYY-MM-DD)" value={dateStr} onChangeText={setDateStr} />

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
                      borderColor: theme.border,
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

          {dailyStudentsQuery.data?.holidayInfo?.isNonWorking && (
            <View style={[styles.banner, { backgroundColor: theme.warningLight }]}>
              <AlertCircle size={16} color={theme.warning} />
              <Text style={{ fontSize: 12, color: theme.text, flex: 1 }}>
                {dailyStudentsQuery.data.holidayInfo.reason} — Students cannot be marked Absent on non-working days.
              </Text>
            </View>
          )}

          {isLocked && (
            <View style={[styles.banner, { backgroundColor: theme.dangerLight }]}>
              <Lock size={16} color={theme.danger} />
              <Text style={{ fontSize: 12, color: theme.danger, flex: 1 }}>
                This attendance session is locked.
              </Text>
              {canUnlock && (
                <Button title="Unlock" variant="outline" onPress={() => setUnlockOpen(true)} />
              )}
            </View>
          )}

          {canMark && !isLocked && studentsList.length > 0 && (
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Button
                title="Mark All Present"
                variant="secondary"
                onPress={() => {
                  const all: Record<string, AttStatus> = {};
                  for (const s of studentsList) all[s.student_id] = 'PRESENT';
                  setDraftStatuses(all);
                }}
              />
              <Button
                title="Mark All Absent"
                variant="outline"
                onPress={() => setConfirmAllAbsent(true)}
              />
              {currentSessionId && canLock && (
                <Button
                  title="Lock Session"
                  variant="outline"
                  icon={<Lock size={14} color={theme.text} />}
                  onPress={async () => {
                    await apiRequest(`/school/attendance/${currentSessionId}/lock`, { method: 'POST' });
                    toast.show('Attendance session locked', 'success');
                    refreshAll();
                  }}
                />
              )}
            </View>
          )}

          {dailyStudentsQuery.isLoading ? (
            <Skeleton height={180} />
          ) : studentsList.length === 0 ? (
            <EmptyState
              icon={<Users size={28} color={theme.textMuted} />}
              title="No active students in this class"
              description="Enroll or assign students to this class to mark daily attendance."
            />
          ) : (
            <View style={{ gap: 8 }}>
              {studentsList.map((s: any) => {
                const cur = draftStatuses[s.student_id];
                return (
                  <View key={s.student_id} style={[styles.studentRow, { borderColor: theme.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 14, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                        {s.full_name}
                      </Text>
                      <Text style={{ fontSize: 11, color: theme.textMuted }}>{s.admission_no}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
                      {ATT_STATUSES.map((st) => {
                        const active = cur === st;
                        return (
                          <Pressable
                            key={st}
                            disabled={!canMark || isLocked}
                            onPress={() =>
                              setDraftStatuses((prev) => ({ ...prev, [s.student_id]: st }))
                            }
                            style={[
                              styles.statusBtn,
                              {
                                backgroundColor: active ? theme.primary : theme.surfaceMuted,
                                borderColor: active ? theme.primary : theme.border,
                              },
                            ]}
                          >
                            <Text style={{ fontSize: 10, color: active ? '#FFFFFF' : theme.text }}>
                              {st.replace('_', ' ')}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                );
              })}

              {canMark && !isLocked && (
                <Button
                  title="Submit Daily Attendance"
                  variant="primary"
                  loading={busy}
                  onPress={handleSubmitAttendance}
                />
              )}
            </View>
          )}
        </Card>
      )}

      {/* TAB: REGISTER */}
      {tab === 'register' && (
        <Card style={{ gap: 10 }}>
          <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>
            Daily Attendance Register ({dateStr})
          </Text>
          {(registerQuery.data?.records || []).length === 0 ? (
            <EmptyState
              icon={<CalendarCheck size={28} color={theme.textMuted} />}
              title="No attendance records for this date"
              description="Submit attendance in the Mark Daily tab to view the register."
            />
          ) : (
            registerQuery.data!.records.map((r: any) => (
              <View key={r.id} style={[styles.listRow, { borderColor: theme.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                    {r.full_name} ({r.admission_no})
                  </Text>
                  <Text style={{ fontSize: 11, color: theme.textMuted }}>
                    {r.class_name} • Marked by {r.marked_by_name || 'Staff'}
                  </Text>
                </View>
                <Badge label={r.status} tone={attTone(r.status)} />
              </View>
            ))
          )}
        </Card>
      )}

      {/* TAB: LEAVES */}
      {tab === 'leaves' && (
        <Card style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>Student Leave Requests</Text>
            <Button title="Add Leave" icon={<Plus size={15} color="#FFFFFF" />} onPress={() => setLeaveOpen(true)} />
          </View>
          {(leavesQuery.data?.leaves || []).map((l: any) => (
            <View key={l.id} style={[styles.listRow, { borderColor: theme.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                  {l.student_name} ({l.leave_type})
                </Text>
                <Text style={{ fontSize: 11, color: theme.textMuted }}>
                  {String(l.start_date).slice(0, 10)} → {String(l.end_date).slice(0, 10)} • {l.reason}
                </Text>
              </View>
              <Badge label={l.status} tone={attTone(l.status)} />
              {l.status === 'PENDING' && canLeaveApprove && (
                <Button
                  title="Approve"
                  variant="outline"
                  onPress={async () => {
                    await apiRequest(`/school/attendance/leaves/${l.id}/approve`, { method: 'POST' });
                    toast.show('Leave approved', 'success');
                    refreshAll();
                  }}
                />
              )}
            </View>
          ))}
        </Card>
      )}

      {/* TAB: CORRECTIONS */}
      {tab === 'corrections' && (
        <Card style={{ gap: 10 }}>
          <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>
            Attendance Corrections
          </Text>
          {(correctionsQuery.data?.corrections || []).length === 0 ? (
            <Text style={{ fontSize: 13, color: theme.textMuted }}>
              No pending or historical attendance corrections.
            </Text>
          ) : (
            correctionsQuery.data!.corrections.map((c: any) => (
              <View key={c.id} style={[styles.listRow, { borderColor: theme.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                    {c.student_name}: {c.original_status} → {c.requested_status}
                  </Text>
                  <Text style={{ fontSize: 11, color: theme.textMuted }}>{c.reason}</Text>
                </View>
                <Badge label={c.status} tone={attTone(c.status)} />
                {c.status === 'PENDING' && canCorrApprove && (
                  <Button
                    title="Approve"
                    variant="outline"
                    onPress={async () => {
                      await apiRequest(`/school/attendance/corrections/${c.id}/approve`, {
                        method: 'POST',
                      });
                      toast.show('Correction approved', 'success');
                      refreshAll();
                    }}
                  />
                )}
              </View>
            ))
          )}
        </Card>
      )}

      {/* MODALS */}
      <ModalDialog
        visible={confirmAllAbsent}
        title="Mark All Students Absent?"
        subtitle="Please confirm before marking every student in this class as Absent."
        onClose={() => setConfirmAllAbsent(false)}
        confirmLabel="Mark All Absent"
        confirmDanger
        onConfirm={() => {
          const all: Record<string, AttStatus> = {};
          for (const s of studentsList) all[s.student_id] = 'ABSENT';
          setDraftStatuses(all);
          setConfirmAllAbsent(false);
        }}
      />

      <ModalDialog
        visible={unlockOpen}
        title="Unlock Attendance Session"
        onClose={() => setUnlockOpen(false)}
        confirmLabel="Unlock"
        onConfirm={async () => {
          if (unlockReason.trim().length < 3) return;
          await apiRequest(`/school/attendance/${currentSessionId}/unlock`, {
            method: 'POST',
            body: JSON.stringify({ reason: unlockReason.trim() }),
          });
          setUnlockOpen(false);
          setUnlockReason('');
          toast.show('Session unlocked', 'success');
          refreshAll();
        }}
      >
        <Input label="Reason for unlocking *" value={unlockReason} onChangeText={setUnlockReason} />
      </ModalDialog>

      <ModalDialog
        visible={leaveOpen}
        title="Add Student Leave Request"
        onClose={() => setLeaveOpen(false)}
        footer={
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
            <Button title="Cancel" variant="outline" onPress={() => setLeaveOpen(false)} />
            <Button
              title="Submit Leave"
              onPress={async () => {
                const sid = leaveStudentId || studentsPickQuery.data?.students?.[0]?.id;
                if (!sid || leaveReason.trim().length < 3) {
                  toast.show('Select student and provide reason', 'error');
                  return;
                }
                await apiRequest('/school/attendance/leaves', {
                  method: 'POST',
                  body: JSON.stringify({
                    studentId: sid,
                    startDate: leaveStart,
                    endDate: leaveEnd,
                    reason: leaveReason.trim(),
                  }),
                });
                setLeaveOpen(false);
                setLeaveReason('');
                toast.show('Leave request created', 'success');
                refreshAll();
              }}
            />
          </View>
        }
      >
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {(studentsPickQuery.data?.students || []).slice(0, 8).map((s: any) => (
              <Pressable
                key={s.id}
                onPress={() => setLeaveStudentId(s.id)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: (leaveStudentId || studentsPickQuery.data?.students?.[0]?.id) === s.id ? theme.primary : theme.surfaceMuted,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 11, color: (leaveStudentId || studentsPickQuery.data?.students?.[0]?.id) === s.id ? '#FFFFFF' : theme.text }}>
                  {s.full_name}
                </Text>
              </Pressable>
            ))}
          </View>
          <Input label="Start Date (YYYY-MM-DD)" value={leaveStart} onChangeText={setLeaveStart} />
          <Input label="End Date (YYYY-MM-DD)" value={leaveEnd} onChangeText={setLeaveEnd} />
          <Input label="Reason *" value={leaveReason} onChangeText={setLeaveReason} />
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
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: RADIUS.md,
  },
  studentRow: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: 10,
    gap: 8,
  },
  statusBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
});
