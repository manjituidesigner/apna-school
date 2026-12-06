import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Plus,
  Settings,
  UserCheck,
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

type WorkspaceSection =
  | 'dashboard'
  | 'profile'
  | 'classes'
  | 'subjects'
  | 'students'
  | 'timetable'
  | 'tasks'
  | 'department'
  | 'documents'
  | 'announcements'
  | 'settings';

function taskTone(status: string): BadgeTone {
  switch (status) {
    case 'COMPLETED':
    case 'VERIFIED':
    case 'ACTIVE':
      return 'success';
    case 'IN_PROGRESS':
      return 'primary';
    case 'PENDING':
      return 'warning';
    case 'CANCELLED':
    case 'REJECTED':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function EmployeeWorkspaceScreen() {
  const { theme } = useTheme();
  const { isMobile } = useResponsive();
  const { user, hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const canAssignTasks =
    user?.userType === 'SCHOOL_SUPER_ADMIN' ||
    user?.userType === 'SUPER_ADMIN' ||
    hasPermission('employee.tasks.assign');

  const [section, setSection] = useState<WorkspaceSection>('dashboard');

  // Profile self-service form
  const [profEmail, setProfEmail] = useState('');
  const [profAddress, setProfAddress] = useState('');
  const [profEmergName, setProfEmergName] = useState('');
  const [profEmergPhone, setProfEmergPhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Assign Task Modal
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskPriority, setTaskPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'>('MEDIUM');
  const [taskDueDate, setTaskDueDate] = useState('');
  const [taskDeptId, setTaskDeptId] = useState('');
  const [savingTask, setSavingTask] = useState(false);

  // Queries
  const dashQuery = useQuery({
    queryKey: ['employee-workspace-dashboard'],
    queryFn: () => apiRequest<any>('/employee/dashboard'),
  });

  const navQuery = useQuery({
    queryKey: ['employee-workspace-nav'],
    queryFn: () =>
      apiRequest<{ navigation: Array<{ key: WorkspaceSection; label: string }> }>(
        '/employee/navigation'
      ),
  });

  const profileQuery = useQuery({
    queryKey: ['employee-workspace-profile'],
    enabled: section === 'profile',
    queryFn: () => apiRequest<any>('/employee/profile'),
  });

  const classesQuery = useQuery({
    queryKey: ['employee-workspace-classes'],
    enabled: section === 'classes',
    queryFn: () => apiRequest<any>('/employee/classes'),
  });

  const subjectsQuery = useQuery({
    queryKey: ['employee-workspace-subjects'],
    enabled: section === 'subjects',
    queryFn: () => apiRequest<{ subjects: any[] }>('/employee/subjects'),
  });

  const studentsQuery = useQuery({
    queryKey: ['employee-workspace-students'],
    enabled: section === 'students',
    queryFn: () => apiRequest<{ students: any[] }>('/employee/students'),
  });

  const timetableQuery = useQuery({
    queryKey: ['employee-workspace-timetable'],
    enabled: section === 'timetable',
    queryFn: () => apiRequest<any>('/employee/timetable'),
  });

  const tasksQuery = useQuery({
    queryKey: ['employee-workspace-tasks'],
    enabled: section === 'tasks',
    queryFn: () => apiRequest<{ tasks: any[] }>('/employee/tasks'),
  });

  const deptQuery = useQuery({
    queryKey: ['employee-workspace-department'],
    enabled: section === 'department',
    queryFn: () => apiRequest<any>('/employee/department'),
  });

  const docsQuery = useQuery({
    queryKey: ['employee-workspace-documents'],
    enabled: section === 'documents',
    queryFn: () => apiRequest<{ documents: any[] }>('/employee/profile/documents'),
  });

  const annQuery = useQuery({
    queryKey: ['employee-workspace-announcements'],
    enabled: section === 'announcements',
    queryFn: () => apiRequest<{ announcements: any[] }>('/employee/announcements'),
  });

  const prefsQuery = useQuery({
    queryKey: ['employee-workspace-prefs'],
    enabled: section === 'settings',
    queryFn: () => apiRequest<{ preferences: any }>('/employee/preferences'),
  });

  const deptsListQuery = useQuery({
    queryKey: ['depts-for-task-assign'],
    enabled: canAssignTasks && taskModalOpen,
    queryFn: () => apiRequest<{ departments: Array<{ id: string; name: string }> }>('/school/departments'),
  });

  useEffect(() => {
    if (profileQuery.data?.employee) {
      const e = profileQuery.data.employee;
      setProfEmail(e.email || '');
      setProfAddress(e.current_address || '');
      setProfEmergName(e.emergency_name || '');
      setProfEmergPhone(e.emergency_phone || '');
    }
  }, [profileQuery.data]);

  const refreshWorkspace = () => {
    queryClient.invalidateQueries({ queryKey: ['employee-workspace-dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['employee-workspace-tasks'] });
    queryClient.invalidateQueries({ queryKey: ['employee-workspace-announcements'] });
  };

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    try {
      await apiRequest('/employee/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          email: profEmail.trim() || null,
          currentAddress: profAddress.trim() || null,
          emergencyName: profEmergName.trim() || null,
          emergencyPhone: profEmergPhone.trim() || null,
        }),
      });
      toast.show('Profile updated', 'success');
      queryClient.invalidateQueries({ queryKey: ['employee-workspace-profile'] });
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Update failed', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCreateTask = async () => {
    if (taskTitle.trim().length < 2) {
      toast.show('Task title is required', 'error');
      return;
    }
    setSavingTask(true);
    try {
      await apiRequest('/school/employee-tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: taskTitle.trim(),
          description: taskDesc.trim() || null,
          priority: taskPriority,
          dueDate: taskDueDate.trim() || null,
          departmentId: taskDeptId || null,
          assigneeUserIds: taskDeptId ? [] : [user?.id],
        }),
      });
      toast.show('Task created & assigned', 'success');
      setTaskModalOpen(false);
      setTaskTitle('');
      setTaskDesc('');
      refreshWorkspace();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Failed to create task', 'error');
    } finally {
      setSavingTask(false);
    }
  };

  const handleUpdateTaskStatus = async (
    taskId: string,
    status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED'
  ) => {
    try {
      await apiRequest(`/employee/tasks/${taskId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      toast.show(`Task marked ${status.replace('_', ' ')}`, 'success');
      refreshWorkspace();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Failed to update task', 'error');
    }
  };

  const dash = dashQuery.data;
  const navItems = navQuery.data?.navigation || [
    { key: 'dashboard', label: 'Dashboard' },
    { key: 'profile', label: 'My Profile' },
    { key: 'tasks', label: 'My Tasks' },
    { key: 'announcements', label: 'Announcements' },
    { key: 'settings', label: 'My Settings' },
  ];

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.headerRow, isMobile && { flexDirection: 'column', alignItems: 'flex-start' }]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.breadcrumb, { color: theme.textMuted }]}>
            Workspace / {dash?.workspaceRole || 'EMPLOYEE'} Portal
          </Text>
          <Text style={[TYPOGRAPHY.pageTitle, { color: theme.text }]}>
            Welcome, {dash?.employee?.full_name || user?.fullName || 'Team Member'}
          </Text>
          <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted, marginTop: 2 }]}>
            {dash?.employee?.designation_name || user?.roleName || 'Staff'}
            {dash?.employee?.department_name ? ` • ${dash.employee.department_name}` : ''}
          </Text>
        </View>
        {canAssignTasks && (
          <Button
            title="Assign Task"
            variant="primary"
            icon={<Plus size={15} color="#FFFFFF" />}
            onPress={() => setTaskModalOpen(true)}
          />
        )}
      </View>

      {/* Dynamic Role-Based Navigation Bar */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
      >
        {navItems.map((item) => {
          const active = section === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => setSection(item.key)}
              style={[
                styles.navChip,
                {
                  backgroundColor: active ? theme.primary : theme.surface,
                  borderColor: active ? theme.primary : theme.border,
                },
              ]}
            >
              <Text
                style={{
                  fontSize: 12,
                  fontFamily: FONT_FAMILY.semiBold,
                  color: active ? '#FFFFFF' : theme.textMuted,
                }}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* SECTION: DASHBOARD */}
      {section === 'dashboard' && (
        <View style={{ gap: SPACING.md }}>
          {dashQuery.isLoading ? (
            <Skeleton height={110} />
          ) : (
            <>
              <View style={styles.kpiGrid}>
                <StatCard title="Assigned Classes" value={dash?.stats?.assignedClasses ?? 0} icon={<BookOpen size={18} color={theme.primary} />} tone="primary" />
                <StatCard title="Assigned Subjects" value={dash?.stats?.assignedSubjects ?? 0} icon={<ClipboardList size={18} color={theme.purple} />} tone="purple" />
                <StatCard title="My Students" value={dash?.stats?.assignedStudents ?? 0} icon={<GraduationCap size={18} color={theme.success} />} tone="success" />
                <StatCard title="Pending Tasks" value={dash?.stats?.pendingTasks ?? 0} icon={<Clock size={18} color={theme.warning} />} tone="warning" />
                <StatCard title="Unread Notices" value={dash?.stats?.unreadAnnouncements ?? 0} icon={<Bell size={18} color={theme.teal} />} tone="teal" />
              </View>

              <Card style={{ gap: 10 }}>
                <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>Pending Tasks</Text>
                {(dash?.recentTasks || []).length === 0 ? (
                  <Text style={{ fontSize: 13, color: theme.textMuted }}>
                    No pending tasks assigned to you.
                  </Text>
                ) : (
                  dash.recentTasks.map((t: any) => (
                    <View key={t.id} style={[styles.listRow, { borderColor: theme.border }]}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 14, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                          {t.title}
                        </Text>
                        <Text style={{ fontSize: 12, color: theme.textMuted }}>
                          Priority: {t.priority} {t.due_date ? `• Due ${String(t.due_date).slice(0, 10)}` : ''}
                        </Text>
                      </View>
                      <Badge label={t.status} tone={taskTone(t.status)} />
                    </View>
                  ))
                )}
              </Card>

              <Card style={{ gap: 10 }}>
                <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>
                  Recent Announcements
                </Text>
                {(dash?.recentAnnouncements || []).length === 0 ? (
                  <Text style={{ fontSize: 13, color: theme.textMuted }}>
                    No recent school announcements.
                  </Text>
                ) : (
                  dash.recentAnnouncements.map((a: any) => (
                    <View key={a.id} style={[styles.listRow, { borderColor: theme.border }]}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 14, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                          {a.title}
                        </Text>
                        <Text style={{ fontSize: 12, color: theme.textMuted }}>
                          {String(a.event_date).slice(0, 10)} • {a.category}
                        </Text>
                      </View>
                      <Badge label={a.is_read ? 'Read' : 'New'} tone={a.is_read ? 'neutral' : 'primary'} />
                    </View>
                  ))
                )}
              </Card>
            </>
          )}
        </View>
      )}

      {/* SECTION: MY PROFILE */}
      {section === 'profile' && (
        <Card style={{ gap: 12 }}>
          <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>My Employee Profile</Text>
          {profileQuery.isLoading ? (
            <Skeleton height={180} />
          ) : !profileQuery.data?.employee ? (
            <EmptyState
              icon={<UserCheck size={28} color={theme.textMuted} />}
              title="No Employee Record Linked"
              description="Your login account is not yet linked to an HR employee record."
            />
          ) : (
            <>
              <Text style={{ fontSize: 13, color: theme.textMuted }}>
                Code: {profileQuery.data.employee.employee_code} • Designation:{' '}
                {profileQuery.data.employee.designation_name || '—'} • Department:{' '}
                {profileQuery.data.employee.department_name || '—'}
              </Text>
              <Input label="Work Email" value={profEmail} onChangeText={setProfEmail} />
              <Input label="Current Address" value={profAddress} onChangeText={setProfAddress} />
              <Input label="Emergency Contact Name" value={profEmergName} onChangeText={setProfEmergName} />
              <Input label="Emergency Contact Phone" value={profEmergPhone} onChangeText={setProfEmergPhone} />
              <Button title="Update Permitted Fields" loading={savingProfile} onPress={handleSaveProfile} />
            </>
          )}
        </Card>
      )}

      {/* SECTION: MY CLASSES */}
      {section === 'classes' && (
        <Card style={{ gap: 10 }}>
          <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>My Assigned Classes</Text>
          {(classesQuery.data?.classTeacherAssignments || []).length === 0 &&
          (classesQuery.data?.subjectClasses || []).length === 0 ? (
            <EmptyState
              icon={<BookOpen size={28} color={theme.textMuted} />}
              title="No classes assigned"
              description="Classes and sections assigned to you will appear here."
            />
          ) : (
            <>
              {(classesQuery.data?.classTeacherAssignments || []).map((c: any) => (
                <View key={c.section_id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View>
                    <Text style={{ fontSize: 14, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                      {c.class_name} — Section {c.section_name}
                    </Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>{c.session_name}</Text>
                  </View>
                  <Badge label="Class Teacher" tone="success" />
                </View>
              ))}
              {(classesQuery.data?.subjectClasses || []).map((s: any) => (
                <View key={s.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View>
                    <Text style={{ fontSize: 14, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                      {s.class_name} — {s.subject_name}
                    </Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>{s.session_name}</Text>
                  </View>
                  <Badge label="Subject Teacher" tone="primary" />
                </View>
              ))}
            </>
          )}
        </Card>
      )}

      {/* SECTION: MY SUBJECTS */}
      {section === 'subjects' && (
        <Card style={{ gap: 10 }}>
          <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>My Assigned Subjects</Text>
          {(subjectsQuery.data?.subjects || []).length === 0 ? (
            <EmptyState
              icon={<ClipboardList size={28} color={theme.textMuted} />}
              title="No subjects allocated"
              description="Subjects allocated to you in Subject Management will appear here."
            />
          ) : (
            subjectsQuery.data!.subjects.map((sub: any) => (
              <View key={sub.id} style={[styles.listRow, { borderColor: theme.border }]}>
                <View>
                  <Text style={{ fontSize: 14, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                    {sub.subject_name} ({sub.subject_code || 'SUB'})
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>
                    {sub.class_name} • Weekly Periods: {sub.weekly_periods || '—'}
                  </Text>
                </View>
                <Badge label="Active" tone="success" />
              </View>
            ))
          )}
        </Card>
      )}

      {/* SECTION: MY STUDENTS */}
      {section === 'students' && (
        <Card style={{ gap: 10 }}>
          <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>
            Students in My Assigned Classes
          </Text>
          {(studentsQuery.data?.students || []).length === 0 ? (
            <EmptyState
              icon={<GraduationCap size={28} color={theme.textMuted} />}
              title="No assigned students"
              description="Only students enrolled in your assigned classes appear here."
            />
          ) : (
            studentsQuery.data!.students.map((st: any) => (
              <View key={st.id} style={[styles.listRow, { borderColor: theme.border }]}>
                <View>
                  <Text style={{ fontSize: 14, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                    {st.full_name} ({st.admission_no})
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>
                    {st.class_name} {st.section || ''} • {st.gender || '—'}
                  </Text>
                </View>
                <Badge label={st.status} tone="success" />
              </View>
            ))
          )}
        </Card>
      )}

      {/* SECTION: MY TIMETABLE */}
      {section === 'timetable' && (
        <Card style={{ gap: 10 }}>
          <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>My Timetable</Text>
          <Text style={{ fontSize: 13, color: theme.textMuted }}>
            {timetableQuery.data?.integrationNote || 'Displaying school bell timings.'}
          </Text>
          {(timetableQuery.data?.periods || []).length > 0 && (
            <View style={{ gap: 8 }}>
              {timetableQuery.data!.periods.map((p: any) => (
                <View key={p.id} style={[styles.listRow, { borderColor: theme.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                      {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][p.day_of_week]} •{' '}
                      {p.period_name} ({p.start_time} - {p.end_time})
                    </Text>
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>
                      {p.class_name} {p.section_name || ''} • {p.subject_name}{' '}
                      {p.room_number ? `• Room ${p.room_number}` : ''}
                    </Text>
                  </View>
                  <Badge label={`v${p.version_number || 1}`} tone="success" />
                </View>
              ))}
            </View>
          )}
          {(timetableQuery.data?.schoolTimings || []).map((t: any) => (
            <View key={t.id} style={[styles.listRow, { borderColor: theme.border }]}>
              <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                {t.timing_type}
              </Text>
              <Text style={{ fontSize: 12, color: theme.textMuted }}>
                {t.opening_time} – {t.closing_time} (Lunch: {t.lunch_break})
              </Text>
            </View>
          ))}
        </Card>
      )}

      {/* SECTION: MY TASKS */}
      {section === 'tasks' && (
        <Card style={{ gap: 10 }}>
          <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>My Tasks</Text>
          {(tasksQuery.data?.tasks || []).length === 0 ? (
            <EmptyState
              icon={<Briefcase size={28} color={theme.textMuted} />}
              title="No tasks assigned"
              description="Tasks assigned to you or your department will appear here."
            />
          ) : (
            tasksQuery.data!.tasks.map((t: any) => (
              <View key={t.id} style={[styles.taskCard, { borderColor: theme.border }]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontSize: 14, fontFamily: FONT_FAMILY.bold, color: theme.text }}>
                    {t.title}
                  </Text>
                  <Badge label={t.status} tone={taskTone(t.status)} />
                </View>
                {t.description ? (
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>{t.description}</Text>
                ) : null}
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                  {t.status === 'PENDING' && (
                    <Button
                      title="Start"
                      variant="outline"
                      onPress={() => handleUpdateTaskStatus(t.id, 'IN_PROGRESS')}
                    />
                  )}
                  {t.status !== 'COMPLETED' && (
                    <Button
                      title="Mark Complete"
                      variant="primary"
                      onPress={() => handleUpdateTaskStatus(t.id, 'COMPLETED')}
                    />
                  )}
                </View>
              </View>
            ))
          )}
        </Card>
      )}

      {/* SECTION: MY DEPARTMENT */}
      {section === 'department' && (
        <Card style={{ gap: 10 }}>
          <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>
            {deptQuery.data?.department?.name || 'My Department'}
          </Text>
          {!deptQuery.data?.department ? (
            <Text style={{ fontSize: 13, color: theme.textMuted }}>
              No department is currently assigned to your employee record.
            </Text>
          ) : (
            <>
              {(deptQuery.data.responsibilities || []).map((r: any) => (
                <Text key={r.id} style={{ fontSize: 12, color: theme.textMuted }}>
                  • {r.title}
                </Text>
              ))}
              {(deptQuery.data.members || []).length > 0 && (
                <>
                  <Text style={[TYPOGRAPHY.label, { color: theme.text, marginTop: 8 }]}>
                    Department Team ({deptQuery.data.members.length})
                  </Text>
                  {deptQuery.data.members.map((m: any) => (
                    <View key={m.id} style={[styles.listRow, { borderColor: theme.border }]}>
                      <Text style={{ fontSize: 13, color: theme.text }}>{m.full_name}</Text>
                      <Text style={{ fontSize: 12, color: theme.textMuted }}>{m.employee_code}</Text>
                    </View>
                  ))}
                </>
              )}
            </>
          )}
        </Card>
      )}

      {/* SECTION: MY DOCUMENTS */}
      {section === 'documents' && (
        <Card style={{ gap: 10 }}>
          <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>My Employment Documents</Text>
          {(docsQuery.data?.documents || []).length === 0 ? (
            <EmptyState
              icon={<FileText size={28} color={theme.textMuted} />}
              title="No documents uploaded"
              description="Your verified employment documents will appear here."
            />
          ) : (
            docsQuery.data!.documents.map((d: any) => (
              <View key={d.id} style={[styles.listRow, { borderColor: theme.border }]}>
                <View>
                  <Text style={{ fontSize: 13, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                    {d.title}
                  </Text>
                  <Text style={{ fontSize: 11, color: theme.textMuted }}>{d.category}</Text>
                </View>
                <Badge label={d.verification_status} tone={taskTone(d.verification_status)} />
              </View>
            ))
          )}
        </Card>
      )}

      {/* SECTION: ANNOUNCEMENTS */}
      {section === 'announcements' && (
        <Card style={{ gap: 10 }}>
          <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>Announcements</Text>
          {(annQuery.data?.announcements || []).map((a: any) => (
            <View key={a.id} style={[styles.listRow, { borderColor: theme.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>
                  {a.title}
                </Text>
                <Text style={{ fontSize: 12, color: theme.textMuted }}>
                  {String(a.event_date).slice(0, 10)} • {a.category}
                </Text>
              </View>
              {!a.is_read ? (
                <Button
                  title="Mark Read"
                  variant="outline"
                  onPress={async () => {
                    await apiRequest(`/employee/announcements/${a.id}/read`, { method: 'POST' });
                    queryClient.invalidateQueries({ queryKey: ['employee-workspace-announcements'] });
                    refreshWorkspace();
                  }}
                />
              ) : (
                <Badge label="Read" tone="neutral" />
              )}
            </View>
          ))}
        </Card>
      )}

      {/* SECTION: MY SETTINGS */}
      {section === 'settings' && (
        <Card style={{ gap: 12 }}>
          <Text style={[TYPOGRAPHY.cardHeading, { color: theme.text }]}>
            Workspace Preferences
          </Text>
          <View style={[styles.listRow, { borderColor: theme.border }]}>
            <Text style={{ fontSize: 13, color: theme.text }}>Email Notifications</Text>
            <Switch
              value={prefsQuery.data?.preferences?.email_notifications ?? true}
              onValueChange={async (val) => {
                await apiRequest('/employee/preferences', {
                  method: 'PATCH',
                  body: JSON.stringify({ emailNotifications: val }),
                });
                queryClient.invalidateQueries({ queryKey: ['employee-workspace-prefs'] });
              }}
            />
          </View>
          <View style={[styles.listRow, { borderColor: theme.border }]}>
            <Text style={{ fontSize: 13, color: theme.text }}>Push Notifications</Text>
            <Switch
              value={prefsQuery.data?.preferences?.push_notifications ?? true}
              onValueChange={async (val) => {
                await apiRequest('/employee/preferences', {
                  method: 'PATCH',
                  body: JSON.stringify({ pushNotifications: val }),
                });
                queryClient.invalidateQueries({ queryKey: ['employee-workspace-prefs'] });
              }}
            />
          </View>
        </Card>
      )}

      {/* MODAL: ASSIGN TASK */}
      <ModalDialog
        visible={taskModalOpen}
        title="Assign Employee Task"
        onClose={() => setTaskModalOpen(false)}
        footer={
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
            <Button title="Cancel" variant="outline" onPress={() => setTaskModalOpen(false)} />
            <Button title="Create & Assign" loading={savingTask} onPress={handleCreateTask} />
          </View>
        }
      >
        <View style={{ gap: 12 }}>
          <Input label="Task Title *" value={taskTitle} onChangeText={setTaskTitle} />
          <Input label="Description" value={taskDesc} onChangeText={setTaskDesc} multiline />
          <Input label="Due Date (YYYY-MM-DD)" value={taskDueDate} onChangeText={setTaskDueDate} />
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            {(['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const).map((p) => (
              <Pressable
                key={p}
                onPress={() => setTaskPriority(p)}
                style={[
                  styles.navChip,
                  {
                    backgroundColor: taskPriority === p ? theme.primary : theme.surfaceMuted,
                    borderColor: taskPriority === p ? theme.primary : theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 11, color: taskPriority === p ? '#FFFFFF' : theme.text }}>
                  {p}
                </Text>
              </Pressable>
            ))}
          </View>
          {(deptsListQuery.data?.departments || []).length > 0 && (
            <View style={{ gap: 6 }}>
              <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>
                Target Department (optional, assigns to all members)
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {deptsListQuery.data!.departments.map((d) => (
                  <Pressable
                    key={d.id}
                    onPress={() => setTaskDeptId(taskDeptId === d.id ? '' : d.id)}
                    style={[
                      styles.navChip,
                      {
                        backgroundColor: taskDeptId === d.id ? theme.primary : theme.surfaceMuted,
                        borderColor: taskDeptId === d.id ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 11, color: taskDeptId === d.id ? '#FFFFFF' : theme.text }}>
                      {d.name}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}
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
  navChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  taskCard: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: 12,
    gap: 6,
  },
});
