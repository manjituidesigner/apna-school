import React, { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  Briefcase,
  Calendar as CalendarIcon,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Edit3,
  Plus,
  Search,
  Sparkles,
  Sun,
  Trash2,
  Upload,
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

interface CalendarSummary {
  totalCalendarDays: number;
  workingDays: number;
  holidays: number;
  upcomingHolidays: number;
  specialWorkingDays: number;
  upcomingEvents: number;
}

interface HolidayItem {
  id: string;
  name: string;
  category: string;
  start_date: string;
  end_date: string;
  description: string | null;
  colour: string;
  scope: 'ALL' | 'CLASSES' | 'DEPARTMENTS';
  notify_parents: boolean;
  notify_staff: boolean;
  status: 'ACTIVE' | 'ARCHIVED';
}

interface WorkingDayItem {
  dayOfWeek: number;
  dayName: string;
  dayType: 'WORKING' | 'WEEKLY_OFF' | 'HALF_DAY' | 'OPTIONAL_WORKING';
}

interface SpecialWorkingDayItem {
  id: string;
  title: string;
  work_date: string;
  working_hours: string;
  reason: string | null;
  status: string;
}

interface VacationItem {
  id: string;
  name: string;
  vacation_type: string;
  start_date: string;
  end_date: string;
  description: string | null;
  status: string;
}

interface SchoolEventItem {
  id: string;
  title: string;
  event_date: string;
  event_type: string;
}

interface SchoolTimingItem {
  id?: string;
  timing_type: 'WEEKDAY' | 'SATURDAY' | 'HALF_DAY' | 'SPECIAL';
  opening_time: string;
  closing_time: string;
  assembly_time: string;
  first_period_start: string;
  lunch_break: string;
  last_period_end: string;
}

type SubTab = 'calendar' | 'holidays' | 'working-days' | 'special-days' | 'vacations' | 'timings';
type CalendarViewMode = 'month' | 'week' | 'year';

const HOLIDAY_CATEGORIES = [
  'ALL',
  'NATIONAL',
  'FESTIVAL',
  'SCHOOL',
  'EXAM_PREP',
  'WEATHER',
  'CUSTOM',
] as const;

const HOLIDAY_COLOURS = ['#EF4444', '#F59E0B', '#3B82F6', '#8B5CF6', '#10B981', '#EC4899'];

const DAY_TYPES: WorkingDayItem['dayType'][] = [
  'WORKING',
  'WEEKLY_OFF',
  'HALF_DAY',
  'OPTIONAL_WORKING',
];

const VACATION_TYPES = ['SUMMER', 'WINTER', 'FESTIVAL', 'MID_TERM', 'CUSTOM'] as const;
const TIMING_TYPES: SchoolTimingItem['timing_type'][] = ['WEEKDAY', 'SATURDAY', 'HALF_DAY', 'SPECIAL'];

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const INDIAN_HOLIDAY_TEMPLATES = [
  { name: 'Republic Day', category: 'NATIONAL', monthDay: '01-26', colour: '#EF4444' },
  { name: 'Independence Day', category: 'NATIONAL', monthDay: '08-15', colour: '#EF4444' },
  { name: 'Gandhi Jayanti', category: 'NATIONAL', monthDay: '10-02', colour: '#EF4444' },
  { name: 'Christmas Day', category: 'FESTIVAL', monthDay: '12-25', colour: '#10B981' },
];

function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function normalizeDate(val: string | undefined | null): string {
  if (!val) return '';
  return val.slice(0, 10);
}

function dayTypeBadgeTone(dt: WorkingDayItem['dayType']): 'success' | 'neutral' | 'warning' | 'info' {
  if (dt === 'WORKING') return 'success';
  if (dt === 'HALF_DAY') return 'warning';
  if (dt === 'OPTIONAL_WORKING') return 'info';
  return 'neutral';
}

export function CalendarScreen() {
  const { colours } = useTheme();
  const { isMobile } = useResponsive();
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const canManage = user?.userType === 'SCHOOL_SUPER_ADMIN' || user?.userType === 'SUPER_ADMIN';

  const today = useMemo(() => new Date(), []);
  const [activeTab, setActiveTab] = useState<SubTab>('calendar');
  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');
  const [cursorYear, setCursorYear] = useState<number>(today.getFullYear());
  const [cursorMonth, setCursorMonth] = useState<number>(today.getMonth() + 1); // 1-12
  const [selectedDate, setSelectedDate] = useState<string>(toDateStr(today));

  // Holidays filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  // Holiday Modal
  const [holidayModalOpen, setHolidayModalOpen] = useState(false);
  const [editingHoliday, setEditingHoliday] = useState<HolidayItem | null>(null);
  const [holName, setHolName] = useState('');
  const [holCategory, setHolCategory] = useState('FESTIVAL');
  const [holStart, setHolStart] = useState(toDateStr(today));
  const [holEnd, setHolEnd] = useState(toDateStr(today));
  const [holColour, setHolColour] = useState('#EF4444');
  const [holScope, setHolScope] = useState<'ALL' | 'CLASSES' | 'DEPARTMENTS'>('ALL');
  const [holNotifyParents, setHolNotifyParents] = useState(true);
  const [holNotifyStaff, setHolNotifyStaff] = useState(true);
  const [holDesc, setHolDesc] = useState('');
  const [savingHoliday, setSavingHoliday] = useState(false);

  // CSV Import Modal
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [csvText, setCsvText] = useState(
    'name,category,startDate,endDate,description\nDiwali Break,FESTIVAL,2026-11-08,2026-11-10,Festival of Lights'
  );
  const [importingCsv, setImportingCsv] = useState(false);

  // Special Working Day Modal
  const [specialModalOpen, setSpecialModalOpen] = useState(false);
  const [editingSpecial, setEditingSpecial] = useState<SpecialWorkingDayItem | null>(null);
  const [specTitle, setSpecTitle] = useState('');
  const [specDate, setSpecDate] = useState(toDateStr(today));
  const [specHours, setSpecHours] = useState('Full Day (08:00 - 14:00)');
  const [specReason, setSpecReason] = useState('');
  const [savingSpecial, setSavingSpecial] = useState(false);

  // Vacation Modal
  const [vacationModalOpen, setVacationModalOpen] = useState(false);
  const [editingVacation, setEditingVacation] = useState<VacationItem | null>(null);
  const [vacName, setVacName] = useState('');
  const [vacType, setVacType] = useState('SUMMER');
  const [vacStart, setVacStart] = useState(toDateStr(today));
  const [vacEnd, setVacEnd] = useState(toDateStr(today));
  const [vacDesc, setVacDesc] = useState('');
  const [savingVacation, setSavingVacation] = useState(false);

  // Working Days local draft
  const [workingDaysDraft, setWorkingDaysDraft] = useState<WorkingDayItem[] | null>(null);
  const [savingWorkingDays, setSavingWorkingDays] = useState(false);

  // Timings state
  const [selectedTimingType, setSelectedTimingType] =
    useState<SchoolTimingItem['timing_type']>('WEEKDAY');
  const [timingForm, setTimingForm] = useState<SchoolTimingItem>({
    timing_type: 'WEEKDAY',
    opening_time: '08:00',
    closing_time: '14:00',
    assembly_time: '08:10',
    first_period_start: '08:30',
    lunch_break: '11:30 - 12:00',
    last_period_end: '13:50',
  });
  const [savingTiming, setSavingTiming] = useState(false);

  // Queries
  const summaryQuery = useQuery({
    queryKey: ['calendar-summary'],
    queryFn: () => apiRequest<{ summary: CalendarSummary }>('/school/calendar/summary'),
  });

  const monthQuery = useQuery({
    queryKey: ['calendar-month', cursorYear, cursorMonth],
    queryFn: () =>
      apiRequest<{
        year: number;
        month: number;
        holidays: HolidayItem[];
        vacations: VacationItem[];
        specialWorkingDays: SpecialWorkingDayItem[];
        workingDays: WorkingDayItem[];
        events: SchoolEventItem[];
      }>(`/school/calendar/month?year=${cursorYear}&month=${cursorMonth}`),
  });

  const yearQuery = useQuery({
    queryKey: ['calendar-year', cursorYear],
    enabled: viewMode === 'year',
    queryFn: () =>
      apiRequest<{ year: number; holidays: HolidayItem[]; vacations: VacationItem[] }>(
        `/school/calendar/year?year=${cursorYear}`
      ),
  });

  const holidaysQuery = useQuery({
    queryKey: ['school-holidays', searchQuery, categoryFilter],
    queryFn: () => {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (categoryFilter !== 'ALL') params.set('category', categoryFilter);
      const qs = params.toString();
      return apiRequest<{ holidays: HolidayItem[] }>(`/school/holidays${qs ? `?${qs}` : ''}`);
    },
  });

  const workingDaysQuery = useQuery({
    queryKey: ['school-working-days'],
    queryFn: async () => {
      const res = await apiRequest<{ workingDays: WorkingDayItem[] }>('/school/working-days');
      return res;
    },
  });

  const specialDaysQuery = useQuery({
    queryKey: ['school-special-working-days'],
    queryFn: () =>
      apiRequest<{ specialWorkingDays: SpecialWorkingDayItem[] }>('/school/special-working-days'),
  });

  const vacationsQuery = useQuery({
    queryKey: ['school-vacations'],
    queryFn: () => apiRequest<{ vacations: VacationItem[] }>('/school/vacations'),
  });

  const timingsQuery = useQuery({
    queryKey: ['school-timings'],
    queryFn: () => apiRequest<{ timings: SchoolTimingItem[] }>('/school/calendar/timings'),
  });

  const invalidateCalendarAll = () => {
    queryClient.invalidateQueries({ queryKey: ['calendar-summary'] });
    queryClient.invalidateQueries({ queryKey: ['calendar-month'] });
    queryClient.invalidateQueries({ queryKey: ['calendar-year'] });
    queryClient.invalidateQueries({ queryKey: ['school-holidays'] });
    queryClient.invalidateQueries({ queryKey: ['school-working-days'] });
    queryClient.invalidateQueries({ queryKey: ['school-special-working-days'] });
    queryClient.invalidateQueries({ queryKey: ['school-vacations'] });
    queryClient.invalidateQueries({ queryKey: ['school-timings'] });
  };

  // Calendar grid helpers
  const monthCells = useMemo(() => {
    const firstDay = new Date(cursorYear, cursorMonth - 1, 1);
    const startDow = firstDay.getDay();
    const daysInMonth = new Date(cursorYear, cursorMonth, 0).getDate();
    const cells: Array<{ dateStr: string; dayNum: number } | null> = [];
    for (let i = 0; i < startDow; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        dateStr: `${cursorYear}-${String(cursorMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        dayNum: d,
      });
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [cursorYear, cursorMonth]);

  const weekCells = useMemo(() => {
    const base = new Date(`${selectedDate}T00:00:00`);
    const dow = base.getDay();
    const start = new Date(base);
    start.setDate(base.getDate() - dow);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return { dateStr: toDateStr(d), dayNum: d.getDate(), dow: d.getDay(), month: d.getMonth() + 1 };
    });
  }, [selectedDate]);

  const workingDayMap = useMemo(() => {
    const map: Record<number, WorkingDayItem['dayType']> = {};
    const list = monthQuery.data?.workingDays || workingDaysQuery.data?.workingDays || [];
    for (const item of list) map[item.dayOfWeek] = item.dayType;
    return map;
  }, [monthQuery.data?.workingDays, workingDaysQuery.data?.workingDays]);

  const getDayMarkers = (dateStr: string) => {
    const holidays = (monthQuery.data?.holidays || []).filter(
      (h) => dateStr >= normalizeDate(h.start_date) && dateStr <= normalizeDate(h.end_date)
    );
    const vacations = (monthQuery.data?.vacations || []).filter(
      (v) => dateStr >= normalizeDate(v.start_date) && dateStr <= normalizeDate(v.end_date)
    );
    const specials = (monthQuery.data?.specialWorkingDays || []).filter(
      (s) => normalizeDate(s.work_date) === dateStr
    );
    const events = (monthQuery.data?.events || []).filter(
      (e) => normalizeDate(e.event_date) === dateStr
    );
    const dow = new Date(`${dateStr}T00:00:00`).getDay();
    const dayType = workingDayMap[dow] || (dow === 0 ? 'WEEKLY_OFF' : 'WORKING');
    return { holidays, vacations, specials, events, dayType };
  };

  const selectedAgenda = useMemo(() => getDayMarkers(selectedDate), [selectedDate, monthQuery.data, workingDayMap]);

  // Handlers
  const goPrevMonth = () => {
    if (cursorMonth === 1) {
      setCursorMonth(12);
      setCursorYear((y) => y - 1);
    } else {
      setCursorMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (cursorMonth === 12) {
      setCursorMonth(1);
      setCursorYear((y) => y + 1);
    } else {
      setCursorMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    setCursorYear(today.getFullYear());
    setCursorMonth(today.getMonth() + 1);
    setSelectedDate(toDateStr(today));
  };

  const openCreateHoliday = (prefill?: Partial<HolidayItem>) => {
    setEditingHoliday(null);
    setHolName(prefill?.name || '');
    setHolCategory(prefill?.category || 'FESTIVAL');
    setHolStart(prefill?.start_date ? normalizeDate(prefill.start_date) : selectedDate);
    setHolEnd(prefill?.end_date ? normalizeDate(prefill.end_date) : selectedDate);
    setHolColour(prefill?.colour || '#EF4444');
    setHolScope(prefill?.scope || 'ALL');
    setHolNotifyParents(prefill?.notify_parents ?? true);
    setHolNotifyStaff(prefill?.notify_staff ?? true);
    setHolDesc(prefill?.description || '');
    setHolidayModalOpen(true);
  };

  const openEditHoliday = (h: HolidayItem) => {
    setEditingHoliday(h);
    setHolName(h.name);
    setHolCategory(h.category);
    setHolStart(normalizeDate(h.start_date));
    setHolEnd(normalizeDate(h.end_date));
    setHolColour(h.colour || '#EF4444');
    setHolScope(h.scope || 'ALL');
    setHolNotifyParents(h.notify_parents);
    setHolNotifyStaff(h.notify_staff);
    setHolDesc(h.description || '');
    setHolidayModalOpen(true);
  };

  const handleSaveHoliday = async () => {
    if (holName.trim().length < 2) {
      toast.show('Holiday name must be at least 2 characters', 'error');
      return;
    }
    setSavingHoliday(true);
    try {
      const payload = {
        name: holName.trim(),
        category: holCategory,
        startDate: holStart.trim(),
        endDate: holEnd.trim(),
        description: holDesc.trim() || null,
        colour: holColour,
        scope: holScope,
        notifyParents: holNotifyParents,
        notifyStaff: holNotifyStaff,
      };
      if (editingHoliday) {
        await apiRequest(`/school/holidays/${editingHoliday.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        toast.show('Holiday updated', 'success');
      } else {
        const res = await apiRequest<{ holiday: HolidayItem; overlapWarning?: string | null }>(
          '/school/holidays',
          {
            method: 'POST',
            body: JSON.stringify(payload),
          }
        );
        toast.show(
          res.overlapWarning ? `Saved (${res.overlapWarning})` : 'Holiday created',
          res.overlapWarning ? 'info' : 'success'
        );
      }
      setHolidayModalOpen(false);
      invalidateCalendarAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Failed to save holiday', 'error');
    } finally {
      setSavingHoliday(false);
    }
  };

  const handleToggleHolidayStatus = async (h: HolidayItem) => {
    const nextStatus = h.status === 'ACTIVE' ? 'ARCHIVED' : 'ACTIVE';
    try {
      await apiRequest(`/school/holidays/${h.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      toast.show(`Holiday ${nextStatus === 'ACTIVE' ? 'activated' : 'archived'}`, 'success');
      invalidateCalendarAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Failed to update status', 'error');
    }
  };

  const handleDeleteHoliday = async (h: HolidayItem) => {
    try {
      await apiRequest(`/school/holidays/${h.id}`, { method: 'DELETE' });
      toast.show('Holiday deleted', 'success');
      invalidateCalendarAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Failed to delete holiday', 'error');
    }
  };

  const handleImportCsv = async () => {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      toast.show('Provide a header and at least one holiday row', 'error');
      return;
    }
    setImportingCsv(true);
    let created = 0;
    try {
      for (let i = 1; i < lines.length; i++) {
        const parts = lines[i].split(',').map((p) => p.trim());
        const [name, category, startDate, endDate, description] = parts;
        if (!name || !startDate || !endDate) continue;
        await apiRequest('/school/holidays', {
          method: 'POST',
          body: JSON.stringify({
            name,
            category: category || 'CUSTOM',
            startDate,
            endDate,
            description: description || null,
          }),
        });
        created++;
      }
      toast.show(`Imported ${created} holiday(s)`, 'success');
      setImportModalOpen(false);
      invalidateCalendarAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'CSV import failed', 'error');
    } finally {
      setImportingCsv(false);
    }
  };

  const handleExportCsv = () => {
    const rows = holidaysQuery.data?.holidays || [];
    const header = 'name,category,startDate,endDate,scope,status,description';
    const body = rows.map(
      (h) =>
        `"${h.name.replace(/"/g, '""')}",${h.category},${normalizeDate(h.start_date)},${normalizeDate(
          h.end_date
        )},${h.scope},${h.status},"${(h.description || '').replace(/"/g, '""')}"`
    );
    const csv = [header, ...body].join('\n');
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `school-holidays-${cursorYear}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.show('Exported holidays CSV', 'success');
    } else {
      toast.show(`Prepared ${rows.length} holiday rows for export`, 'info');
    }
  };

  const effectiveWorkingDays = workingDaysDraft || workingDaysQuery.data?.workingDays || [];

  const handleSaveWorkingDays = async () => {
    if (effectiveWorkingDays.length === 0) return;
    setSavingWorkingDays(true);
    try {
      await apiRequest('/school/working-days', {
        method: 'PUT',
        body: JSON.stringify({ days: effectiveWorkingDays }),
      });
      setWorkingDaysDraft(null);
      toast.show('Working days configuration saved', 'success');
      invalidateCalendarAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Failed to save working days', 'error');
    } finally {
      setSavingWorkingDays(false);
    }
  };

  const handleSaveSpecialDay = async () => {
    if (specTitle.trim().length < 2) {
      toast.show('Title is required', 'error');
      return;
    }
    setSavingSpecial(true);
    try {
      const payload = {
        title: specTitle.trim(),
        workDate: specDate.trim(),
        workingHours: specHours.trim() || 'Full Day',
        reason: specReason.trim() || null,
      };
      if (editingSpecial) {
        await apiRequest(`/school/special-working-days/${editingSpecial.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        toast.show('Special working day updated', 'success');
      } else {
        await apiRequest('/school/special-working-days', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        toast.show('Special working day added', 'success');
      }
      setSpecialModalOpen(false);
      invalidateCalendarAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Failed to save special working day', 'error');
    } finally {
      setSavingSpecial(false);
    }
  };

  const handleSaveVacation = async () => {
    if (vacName.trim().length < 2) {
      toast.show('Vacation name is required', 'error');
      return;
    }
    setSavingVacation(true);
    try {
      const payload = {
        name: vacName.trim(),
        vacationType: vacType,
        startDate: vacStart.trim(),
        endDate: vacEnd.trim(),
        description: vacDesc.trim() || null,
      };
      if (editingVacation) {
        await apiRequest(`/school/vacations/${editingVacation.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        toast.show('Vacation updated', 'success');
      } else {
        await apiRequest('/school/vacations', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        toast.show('Vacation created', 'success');
      }
      setVacationModalOpen(false);
      invalidateCalendarAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Failed to save vacation', 'error');
    } finally {
      setSavingVacation(false);
    }
  };

  const selectTimingType = (t: SchoolTimingItem['timing_type']) => {
    setSelectedTimingType(t);
    const found = (timingsQuery.data?.timings || []).find((row) => row.timing_type === t);
    if (found) {
      setTimingForm(found);
    } else {
      setTimingForm({
        timing_type: t,
        opening_time: t === 'SATURDAY' || t === 'HALF_DAY' ? '08:00' : '08:00',
        closing_time: t === 'SATURDAY' || t === 'HALF_DAY' ? '12:00' : '14:00',
        assembly_time: '08:10',
        first_period_start: '08:30',
        lunch_break: t === 'HALF_DAY' ? '10:30 - 10:50' : '11:30 - 12:00',
        last_period_end: t === 'SATURDAY' || t === 'HALF_DAY' ? '11:50' : '13:50',
      });
    }
  };

  const handleSaveTimings = async () => {
    setSavingTiming(true);
    try {
      await apiRequest('/school/calendar/timings', {
        method: 'PUT',
        body: JSON.stringify({
          timingType: selectedTimingType,
          openingTime: timingForm.opening_time,
          closingTime: timingForm.closing_time,
          assemblyTime: timingForm.assembly_time,
          firstPeriodStart: timingForm.first_period_start,
          lunchBreak: timingForm.lunch_break,
          lastPeriodEnd: timingForm.last_period_end,
        }),
      });
      toast.show(`${selectedTimingType} timings saved`, 'success');
      invalidateCalendarAll();
    } catch (e: unknown) {
      toast.show(e instanceof Error ? e.message : 'Failed to save timings', 'error');
    } finally {
      setSavingTiming(false);
    }
  };

  const holidayColumns: TableColumn<HolidayItem>[] = [
    {
      key: 'name',
      label: 'Holiday',
      render: (h) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={[styles.colourDot, { backgroundColor: h.colour || colours.danger }]} />
          <View>
            <Text style={[styles.cellTitle, { color: colours.text }]}>{h.name}</Text>
            {h.description ? (
              <Text style={[styles.cellSub, { color: colours.textSecondary }]} numberOfLines={1}>
                {h.description}
              </Text>
            ) : null}
          </View>
        </View>
      ),
    },
    {
      key: 'category',
      label: 'Category',
      render: (h) => <Badge label={h.category} tone="info" />,
    },
    {
      key: 'dates',
      label: 'Dates',
      render: (h) => {
        const s = normalizeDate(h.start_date);
        const e = normalizeDate(h.end_date);
        return (
          <Text style={[styles.cellText, { color: colours.text }]}>
            {s === e ? s : `${s} → ${e}`}
          </Text>
        );
      },
    },
    {
      key: 'scope',
      label: 'Scope',
      render: (h) => <Badge label={h.scope} tone="neutral" />,
    },
    {
      key: 'status',
      label: 'Status',
      render: (h) => (
        <Badge label={h.status} tone={h.status === 'ACTIVE' ? 'success' : 'neutral'} />
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (h) =>
        canManage ? (
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <Pressable onPress={() => openEditHoliday(h)} style={styles.iconBtn}>
              <Edit3 size={16} color={colours.primary} />
            </Pressable>
            <Pressable
              onPress={() => openCreateHoliday({ ...h, name: `${h.name} (Copy)` })}
              style={styles.iconBtn}
            >
              <Copy size={16} color={colours.textSecondary} />
            </Pressable>
            <Pressable onPress={() => handleToggleHolidayStatus(h)} style={styles.iconBtn}>
              <Archive size={16} color={colours.warning} />
            </Pressable>
            <Pressable onPress={() => handleDeleteHoliday(h)} style={styles.iconBtn}>
              <Trash2 size={16} color={colours.danger} />
            </Pressable>
          </View>
        ) : (
          <Text style={[styles.cellSub, { color: colours.textMuted }]}>View only</Text>
        ),
    },
  ];

  const summary = summaryQuery.data?.summary;

  return (
    <View style={styles.container}>
      {/* Page Header */}
      <View style={[styles.headerRow, isMobile && { flexDirection: 'column', alignItems: 'flex-start' }]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.breadcrumb, { color: colours.textMuted }]}>
            Dashboard / School Setup / Calendar & Holidays
          </Text>
          <Text style={[styles.pageTitle, { color: colours.text }]}>School Calendar</Text>
          <Text style={[styles.pageSubtitle, { color: colours.textSecondary }]}>
            Manage weekly offs, holidays, vacations, special working days and school timings.
          </Text>
        </View>
        {canManage && (
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Button
              label="Import CSV"
              variant="secondary"
              icon={<Upload size={16} color={colours.text} />}
              onPress={() => setImportModalOpen(true)}
            />
            <Button
              label="Add Holiday"
              variant="primary"
              icon={<Plus size={16} color="#FFFFFF" />}
              onPress={() => openCreateHoliday()}
            />
          </View>
        )}
      </View>

      {/* KPI Summary Cards */}
      {summaryQuery.isLoading ? (
        <View style={styles.kpiGrid}>
          {[1, 2, 3, 4, 5, 6].map((k) => (
            <View key={k} style={{ width: isMobile ? '48%' : '15.5%' }}>
              <Skeleton height={86} />
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.kpiGrid}>
          <View style={{ width: isMobile ? '48%' : '15.5%' }}>
            <StatCard
              label="Month Days"
              value={String(summary?.totalCalendarDays ?? 0)}
              icon={<CalendarIcon size={18} color={colours.primary} />}
              accent={colours.primary}
            />
          </View>
          <View style={{ width: isMobile ? '48%' : '15.5%' }}>
            <StatCard
              label="Working Days"
              value={String(summary?.workingDays ?? 0)}
              icon={<Briefcase size={18} color={colours.success} />}
              accent={colours.success}
            />
          </View>
          <View style={{ width: isMobile ? '48%' : '15.5%' }}>
            <StatCard
              label="Active Holidays"
              value={String(summary?.holidays ?? 0)}
              icon={<Sun size={18} color={colours.danger} />}
              accent={colours.danger}
            />
          </View>
          <View style={{ width: isMobile ? '48%' : '15.5%' }}>
            <StatCard
              label="Upcoming"
              value={String(summary?.upcomingHolidays ?? 0)}
              icon={<CalendarDays size={18} color={colours.warning} />}
              accent={colours.warning}
            />
          </View>
          <View style={{ width: isMobile ? '48%' : '15.5%' }}>
            <StatCard
              label="Special Days"
              value={String(summary?.specialWorkingDays ?? 0)}
              icon={<Sparkles size={18} color="#8B5CF6" />}
              accent="#8B5CF6"
            />
          </View>
          <View style={{ width: isMobile ? '48%' : '15.5%' }}>
            <StatCard
              label="School Events"
              value={String(summary?.upcomingEvents ?? 0)}
              icon={<Clock size={18} color="#0EA5E9" />}
              accent="#0EA5E9"
            />
          </View>
        </View>
      )}

      {/* Sub-Tabs */}
      <View style={styles.tabBar}>
        {(
          [
            { key: 'calendar', label: 'Calendar' },
            { key: 'holidays', label: 'Holidays' },
            { key: 'working-days', label: 'Working Days' },
            { key: 'special-days', label: 'Special Days' },
            { key: 'vacations', label: 'Vacations' },
            { key: 'timings', label: 'Timings' },
          ] as { key: SubTab; label: string }[]
        ).map((tab) => {
          const active = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => setActiveTab(tab.key)}
              style={[
                styles.tabChip,
                {
                  backgroundColor: active ? colours.primary : colours.surface,
                  borderColor: active ? colours.primary : colours.border,
                },
              ]}
            >
              <Text style={[styles.tabLabel, { color: active ? '#FFFFFF' : colours.textSecondary }]}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* TAB 1: CALENDAR */}
      {activeTab === 'calendar' && (
        <View style={{ gap: SPACING.md }}>
          <Card>
            <View
              style={[
                styles.calToolbar,
                isMobile && { flexDirection: 'column', alignItems: 'flex-start' },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Pressable
                  onPress={goPrevMonth}
                  style={[styles.navArrow, { borderColor: colours.border }]}
                >
                  <ChevronLeft size={18} color={colours.text} />
                </Pressable>
                <Text style={[styles.monthHeading, { color: colours.text }]}>
                  {viewMode === 'year'
                    ? `${cursorYear}`
                    : `${MONTH_NAMES[cursorMonth - 1]} ${cursorYear}`}
                </Text>
                <Pressable
                  onPress={goNextMonth}
                  style={[styles.navArrow, { borderColor: colours.border }]}
                >
                  <ChevronRight size={18} color={colours.text} />
                </Pressable>
                <Button label="Today" variant="ghost" onPress={goToday} />
              </View>

              <View style={{ flexDirection: 'row', gap: 6 }}>
                {(['month', 'week', 'year'] as CalendarViewMode[]).map((mode) => (
                  <Pressable
                    key={mode}
                    onPress={() => setViewMode(mode)}
                    style={[
                      styles.modeBtn,
                      {
                        backgroundColor:
                          viewMode === mode ? colours.primarySoft : 'transparent',
                        borderColor: viewMode === mode ? colours.primary : colours.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontFamily: FONT_FAMILY.semibold,
                        fontSize: 12,
                        color: viewMode === mode ? colours.primary : colours.textSecondary,
                        textTransform: 'capitalize',
                      }}
                    >
                      {mode}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            {/* Legend */}
            <View style={styles.legendRow}>
              {[
                { label: 'Holiday', colour: '#EF4444' },
                { label: 'Vacation', colour: '#8B5CF6' },
                { label: 'Special Working', colour: '#10B981' },
                { label: 'Weekly Off', colour: '#94A3B8' },
                { label: 'Event', colour: '#0EA5E9' },
              ].map((l) => (
                <View key={l.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View style={[styles.legendDot, { backgroundColor: l.colour }]} />
                  <Text style={{ fontSize: 12, color: colours.textSecondary }}>{l.label}</Text>
                </View>
              ))}
            </View>

            {/* MONTH VIEW */}
            {viewMode === 'month' && (
              <View style={{ marginTop: SPACING.md }}>
                <View style={styles.weekHeader}>
                  {WEEKDAY_SHORT.map((d) => (
                    <Text key={d} style={[styles.weekHeaderText, { color: colours.textMuted }]}>
                      {d}
                    </Text>
                  ))}
                </View>
                <View style={styles.monthGrid}>
                  {monthCells.map((cell, idx) => {
                    if (!cell) {
                      return <View key={`empty-${idx}`} style={styles.dayCellEmpty} />;
                    }
                    const { holidays, vacations, specials, events, dayType } = getDayMarkers(
                      cell.dateStr
                    );
                    const isSelected = cell.dateStr === selectedDate;
                    const isToday = cell.dateStr === toDateStr(today);
                    const isWeeklyOff = dayType === 'WEEKLY_OFF';
                    return (
                      <Pressable
                        key={cell.dateStr}
                        onPress={() => setSelectedDate(cell.dateStr)}
                        style={[
                          styles.dayCell,
                          {
                            borderColor: isSelected ? colours.primary : colours.border,
                            backgroundColor: isSelected
                              ? colours.primarySoft
                              : isWeeklyOff
                                ? colours.surfaceAlt
                                : colours.surface,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.dayNum,
                            {
                              color: isToday
                                ? colours.primary
                                : isWeeklyOff
                                  ? colours.textMuted
                                  : colours.text,
                            },
                          ]}
                        >
                          {cell.dayNum}
                        </Text>
                        <View style={styles.dotRow}>
                          {holidays.slice(0, 2).map((h) => (
                            <View
                              key={h.id}
                              style={[
                                styles.cellDot,
                                { backgroundColor: h.colour || '#EF4444' },
                              ]}
                            />
                          ))}
                          {vacations.length > 0 && (
                            <View style={[styles.cellDot, { backgroundColor: '#8B5CF6' }]} />
                          )}
                          {specials.length > 0 && (
                            <View style={[styles.cellDot, { backgroundColor: '#10B981' }]} />
                          )}
                          {events.length > 0 && (
                            <View style={[styles.cellDot, { backgroundColor: '#0EA5E9' }]} />
                          )}
                        </View>
                        {!isMobile && holidays[0] && (
                          <Text
                            numberOfLines={1}
                            style={[styles.cellTag, { color: holidays[0].colour || '#EF4444' }]}
                          >
                            {holidays[0].name}
                          </Text>
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}

            {/* WEEK VIEW */}
            {viewMode === 'week' && (
              <View style={styles.weekGrid}>
                {weekCells.map((cell) => {
                  const { holidays, vacations, specials, dayType } = getDayMarkers(cell.dateStr);
                  const isSelected = cell.dateStr === selectedDate;
                  return (
                    <Pressable
                      key={cell.dateStr}
                      onPress={() => setSelectedDate(cell.dateStr)}
                      style={[
                        styles.weekCard,
                        {
                          borderColor: isSelected ? colours.primary : colours.border,
                          backgroundColor: isSelected ? colours.primarySoft : colours.surface,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 12, color: colours.textMuted }}>
                        {WEEKDAY_SHORT[cell.dow]}
                      </Text>
                      <Text style={{ fontSize: 18, fontFamily: FONT_FAMILY.bold, color: colours.text }}>
                        {cell.dayNum}
                      </Text>
                      <Badge label={dayType} tone={dayTypeBadgeTone(dayType)} />
                      {holidays.map((h) => (
                        <Text key={h.id} style={{ fontSize: 11, color: h.colour }} numberOfLines={1}>
                          {h.name}
                        </Text>
                      ))}
                      {vacations.map((v) => (
                        <Text key={v.id} style={{ fontSize: 11, color: '#8B5CF6' }} numberOfLines={1}>
                          {v.name}
                        </Text>
                      ))}
                      {specials.map((s) => (
                        <Text key={s.id} style={{ fontSize: 11, color: '#10B981' }} numberOfLines={1}>
                          {s.title}
                        </Text>
                      ))}
                    </Pressable>
                  );
                })}
              </View>
            )}

            {/* YEAR VIEW */}
            {viewMode === 'year' && (
              <View style={styles.yearGrid}>
                {MONTH_NAMES.map((mName, idx) => {
                  const mNum = idx + 1;
                  const prefix = `${cursorYear}-${String(mNum).padStart(2, '0')}`;
                  const holCount = (yearQuery.data?.holidays || []).filter(
                    (h) =>
                      normalizeDate(h.start_date).startsWith(prefix) ||
                      normalizeDate(h.end_date).startsWith(prefix)
                  ).length;
                  const vacCount = (yearQuery.data?.vacations || []).filter(
                    (v) =>
                      normalizeDate(v.start_date).startsWith(prefix) ||
                      normalizeDate(v.end_date).startsWith(prefix)
                  ).length;
                  return (
                    <Pressable
                      key={mName}
                      onPress={() => {
                        setCursorMonth(mNum);
                        setViewMode('month');
                      }}
                      style={[
                        styles.yearCard,
                        { borderColor: colours.border, backgroundColor: colours.surface },
                      ]}
                    >
                      <Text style={{ fontFamily: FONT_FAMILY.semibold, color: colours.text }}>
                        {mName}
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                        <Badge label={`${holCount} Holidays`} tone={holCount > 0 ? 'danger' : 'neutral'} />
                        {vacCount > 0 && <Badge label={`${vacCount} Vac`} tone="info" />}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </Card>

          {/* Selected Date Agenda */}
          <Card>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View>
                <Text style={[styles.sectionTitle, { color: colours.text }]}>
                  Agenda for {selectedDate}
                </Text>
                <Text style={{ fontSize: 13, color: colours.textSecondary }}>
                  Schedule classification: {selectedAgenda.dayType.replace(/_/g, ' ')}
                </Text>
              </View>
              {canManage && (
                <Button
                  label="Add Holiday Here"
                  variant="secondary"
                  icon={<Plus size={15} color={colours.text} />}
                  onPress={() => openCreateHoliday({ start_date: selectedDate, end_date: selectedDate })}
                />
              )}
            </View>
            <View style={{ marginTop: SPACING.sm, gap: 8 }}>
              {selectedAgenda.holidays.map((h) => (
                <View key={h.id} style={[styles.agendaItem, { borderColor: colours.border }]}>
                  <View style={[styles.colourDot, { backgroundColor: h.colour || '#EF4444' }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.cellTitle, { color: colours.text }]}>{h.name}</Text>
                    <Text style={{ fontSize: 12, color: colours.textSecondary }}>
                      {h.category} • Scope: {h.scope}
                    </Text>
                  </View>
                  <Badge label="Holiday" tone="danger" />
                </View>
              ))}
              {selectedAgenda.vacations.map((v) => (
                <View key={v.id} style={[styles.agendaItem, { borderColor: colours.border }]}>
                  <View style={[styles.colourDot, { backgroundColor: '#8B5CF6' }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.cellTitle, { color: colours.text }]}>{v.name}</Text>
                    <Text style={{ fontSize: 12, color: colours.textSecondary }}>
                      {v.vacation_type} Vacation
                    </Text>
                  </View>
                  <Badge label="Vacation" tone="info" />
                </View>
              ))}
              {selectedAgenda.specials.map((s) => (
                <View key={s.id} style={[styles.agendaItem, { borderColor: colours.border }]}>
                  <View style={[styles.colourDot, { backgroundColor: '#10B981' }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.cellTitle, { color: colours.text }]}>{s.title}</Text>
                    <Text style={{ fontSize: 12, color: colours.textSecondary }}>
                      {s.working_hours} {s.reason ? `• ${s.reason}` : ''}
                    </Text>
                  </View>
                  <Badge label="Special Working Day" tone="success" />
                </View>
              ))}
              {selectedAgenda.events.map((e) => (
                <View key={e.id} style={[styles.agendaItem, { borderColor: colours.border }]}>
                  <View style={[styles.colourDot, { backgroundColor: '#0EA5E9' }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.cellTitle, { color: colours.text }]}>{e.title}</Text>
                    <Text style={{ fontSize: 12, color: colours.textSecondary }}>
                      {e.event_type}
                    </Text>
                  </View>
                  <Badge label="Event" tone="info" />
                </View>
              ))}
              {selectedAgenda.holidays.length === 0 &&
                selectedAgenda.vacations.length === 0 &&
                selectedAgenda.specials.length === 0 &&
                selectedAgenda.events.length === 0 && (
                  <Text style={{ fontSize: 13, color: colours.textMuted }}>
                    No holidays, vacations, or special events recorded for {selectedDate}.
                  </Text>
                )}
            </View>
          </Card>
        </View>
      )}

      {/* TAB 2: HOLIDAYS */}
      {activeTab === 'holidays' && (
        <View style={{ gap: SPACING.md }}>
          {canManage && (
            <Card>
              <Text style={[styles.sectionTitle, { color: colours.text }]}>
                Quick Indian Holiday Templates ({cursorYear})
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                {INDIAN_HOLIDAY_TEMPLATES.map((tpl) => (
                  <Button
                    key={tpl.name}
                    label={`+ ${tpl.name}`}
                    variant="secondary"
                    onPress={() =>
                      openCreateHoliday({
                        name: tpl.name,
                        category: tpl.category,
                        start_date: `${cursorYear}-${tpl.monthDay}`,
                        end_date: `${cursorYear}-${tpl.monthDay}`,
                        colour: tpl.colour,
                      })
                    }
                  />
                ))}
              </View>
            </Card>
          )}

          <Card>
            <View style={[styles.filterBar, isMobile && { flexDirection: 'column' }]}>
              <View style={{ flex: 1, minWidth: 220 }}>
                <Input
                  placeholder="Search holidays by name or description..."
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  leftIcon={<Search size={16} color={colours.textMuted} />}
                />
              </View>
              <Button
                label="Export CSV"
                variant="secondary"
                icon={<Download size={16} color={colours.text} />}
                onPress={handleExportCsv}
              />
            </View>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 10 }}>
              {HOLIDAY_CATEGORIES.map((cat) => {
                const active = categoryFilter === cat;
                return (
                  <Pressable
                    key={cat}
                    onPress={() => setCategoryFilter(cat)}
                    style={[
                      styles.filterChip,
                      {
                        backgroundColor: active ? colours.primarySoft : colours.surfaceAlt,
                        borderColor: active ? colours.primary : colours.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontFamily: FONT_FAMILY.medium,
                        color: active ? colours.primary : colours.textSecondary,
                      }}
                    >
                      {cat.replace('_', ' ')}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {holidaysQuery.isLoading ? (
              <Skeleton height={220} />
            ) : (holidaysQuery.data?.holidays || []).length === 0 ? (
              <EmptyState
                title="No holidays configured"
                description="Add national holidays, festivals, or school holidays using the button above."
                icon={<Sun size={28} color={colours.textMuted} />}
              />
            ) : (
              <DataTable
                data={holidaysQuery.data?.holidays || []}
                columns={holidayColumns}
                keyExtractor={(item) => item.id}
              />
            )}
          </Card>
        </View>
      )}

      {/* TAB 3: WORKING DAYS */}
      {activeTab === 'working-days' && (
        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View>
              <Text style={[styles.sectionTitle, { color: colours.text }]}>
                Weekly Working Days Policy
              </Text>
              <Text style={{ fontSize: 13, color: colours.textSecondary }}>
                Configure which days of the week are regular working days, half days, or weekly offs.
              </Text>
            </View>
            {canManage && (
              <Button
                label="Save Policy"
                variant="primary"
                loading={savingWorkingDays}
                onPress={handleSaveWorkingDays}
              />
            )}
          </View>

          <View style={{ marginTop: SPACING.md, gap: 10 }}>
            {effectiveWorkingDays.map((day) => (
              <View
                key={day.dayOfWeek}
                style={[
                  styles.workingDayRow,
                  { borderColor: colours.border },
                  isMobile && { flexDirection: 'column', alignItems: 'flex-start', gap: 8 },
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 140 }}>
                  <Text style={[styles.cellTitle, { color: colours.text }]}>{day.dayName}</Text>
                  <Badge label={day.dayType.replace('_', ' ')} tone={dayTypeBadgeTone(day.dayType)} />
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {DAY_TYPES.map((dt) => {
                    const active = day.dayType === dt;
                    return (
                      <Pressable
                        key={dt}
                        disabled={!canManage}
                        onPress={() => {
                          const updated = effectiveWorkingDays.map((d) =>
                            d.dayOfWeek === day.dayOfWeek ? { ...d, dayType: dt } : d
                          );
                          setWorkingDaysDraft(updated);
                        }}
                        style={[
                          styles.filterChip,
                          {
                            backgroundColor: active ? colours.primary : colours.surfaceAlt,
                            borderColor: active ? colours.primary : colours.border,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 11,
                            fontFamily: FONT_FAMILY.medium,
                            color: active ? '#FFFFFF' : colours.textSecondary,
                          }}
                        >
                          {dt.replace(/_/g, ' ')}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
          </View>
        </Card>
      )}

      {/* TAB 4: SPECIAL WORKING DAYS */}
      {activeTab === 'special-days' && (
        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <View>
              <Text style={[styles.sectionTitle, { color: colours.text }]}>
                Special Working Days
              </Text>
              <Text style={{ fontSize: 13, color: colours.textSecondary }}>
                Override weekly offs for extra classes, PTM, or annual events.
              </Text>
            </View>
            {canManage && (
              <Button
                label="Add Special Day"
                variant="primary"
                icon={<Plus size={16} color="#FFFFFF" />}
                onPress={() => {
                  setEditingSpecial(null);
                  setSpecTitle('');
                  setSpecDate(selectedDate);
                  setSpecHours('Full Day (08:00 - 14:00)');
                  setSpecReason('');
                  setSpecialModalOpen(true);
                }}
              />
            )}
          </View>

          {(specialDaysQuery.data?.specialWorkingDays || []).length === 0 ? (
            <EmptyState
              title="No special working days"
              description="Add a special working day when school operates on a weekend or scheduled off."
              icon={<Sparkles size={28} color={colours.textMuted} />}
            />
          ) : (
            <View style={{ gap: 10 }}>
              {(specialDaysQuery.data?.specialWorkingDays || []).map((item) => (
                <View key={item.id} style={[styles.agendaItem, { borderColor: colours.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.cellTitle, { color: colours.text }]}>{item.title}</Text>
                    <Text style={{ fontSize: 12, color: colours.textSecondary }}>
                      {normalizeDate(item.work_date)} • {item.working_hours}
                      {item.reason ? ` • ${item.reason}` : ''}
                    </Text>
                  </View>
                  <Badge label={item.status} tone="success" />
                  {canManage && (
                    <Pressable
                      onPress={() => {
                        setEditingSpecial(item);
                        setSpecTitle(item.title);
                        setSpecDate(normalizeDate(item.work_date));
                        setSpecHours(item.working_hours);
                        setSpecReason(item.reason || '');
                        setSpecialModalOpen(true);
                      }}
                      style={styles.iconBtn}
                    >
                      <Edit3 size={16} color={colours.primary} />
                    </Pressable>
                  )}
                </View>
              ))}
            </View>
          )}
        </Card>
      )}

      {/* TAB 5: VACATIONS */}
      {activeTab === 'vacations' && (
        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <View>
              <Text style={[styles.sectionTitle, { color: colours.text }]}>
                School Vacations
              </Text>
              <Text style={{ fontSize: 13, color: colours.textSecondary }}>
                Configure multi-week summer, winter, or festival breaks.
              </Text>
            </View>
            {canManage && (
              <Button
                label="Add Vacation"
                variant="primary"
                icon={<Plus size={16} color="#FFFFFF" />}
                onPress={() => {
                  setEditingVacation(null);
                  setVacName('');
                  setVacType('SUMMER');
                  setVacStart(selectedDate);
                  setVacEnd(selectedDate);
                  setVacDesc('');
                  setVacationModalOpen(true);
                }}
              />
            )}
          </View>

          {(vacationsQuery.data?.vacations || []).length === 0 ? (
            <EmptyState
              title="No vacations scheduled"
              description="Define summer, winter, or mid-term breaks for the academic calendar."
              icon={<CalendarDays size={28} color={colours.textMuted} />}
            />
          ) : (
            <View style={{ gap: 10 }}>
              {(vacationsQuery.data?.vacations || []).map((v) => (
                <View key={v.id} style={[styles.agendaItem, { borderColor: colours.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.cellTitle, { color: colours.text }]}>{v.name}</Text>
                    <Text style={{ fontSize: 12, color: colours.textSecondary }}>
                      {normalizeDate(v.start_date)} → {normalizeDate(v.end_date)}
                      {v.description ? ` • ${v.description}` : ''}
                    </Text>
                  </View>
                  <Badge label={v.vacation_type} tone="info" />
                  {canManage && (
                    <Pressable
                      onPress={() => {
                        setEditingVacation(v);
                        setVacName(v.name);
                        setVacType(v.vacation_type);
                        setVacStart(normalizeDate(v.start_date));
                        setVacEnd(normalizeDate(v.end_date));
                        setVacDesc(v.description || '');
                        setVacationModalOpen(true);
                      }}
                      style={styles.iconBtn}
                    >
                      <Edit3 size={16} color={colours.primary} />
                    </Pressable>
                  )}
                </View>
              ))}
            </View>
          )}
        </Card>
      )}

      {/* TAB 6: SCHOOL TIMINGS */}
      {activeTab === 'timings' && (
        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <View>
              <Text style={[styles.sectionTitle, { color: colours.text }]}>
                School Bell & Daily Timings
              </Text>
              <Text style={{ fontSize: 13, color: colours.textSecondary }}>
                Set opening, assembly, first period, lunch break and dismissal timings.
              </Text>
            </View>
            {canManage && (
              <Button
                label="Save Timings"
                variant="primary"
                loading={savingTiming}
                onPress={handleSaveTimings}
              />
            )}
          </View>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: SPACING.md }}>
            {TIMING_TYPES.map((t) => {
              const active = selectedTimingType === t;
              return (
                <Pressable
                  key={t}
                  onPress={() => selectTimingType(t)}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: active ? colours.primary : colours.surfaceAlt,
                      borderColor: active ? colours.primary : colours.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontFamily: FONT_FAMILY.medium,
                      color: active ? '#FFFFFF' : colours.textSecondary,
                    }}
                  >
                    {t.replace('_', ' ')}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={{ gap: 12 }}>
            <Input
              label="Opening Time"
              value={timingForm.opening_time}
              onChangeText={(v) => setTimingForm((f) => ({ ...f, opening_time: v }))}
              placeholder="08:00"
            />
            <Input
              label="Assembly Time"
              value={timingForm.assembly_time}
              onChangeText={(v) => setTimingForm((f) => ({ ...f, assembly_time: v }))}
              placeholder="08:10"
            />
            <Input
              label="First Period Start"
              value={timingForm.first_period_start}
              onChangeText={(v) => setTimingForm((f) => ({ ...f, first_period_start: v }))}
              placeholder="08:30"
            />
            <Input
              label="Lunch Break"
              value={timingForm.lunch_break}
              onChangeText={(v) => setTimingForm((f) => ({ ...f, lunch_break: v }))}
              placeholder="11:30 - 12:00"
            />
            <Input
              label="Last Period End"
              value={timingForm.last_period_end}
              onChangeText={(v) => setTimingForm((f) => ({ ...f, last_period_end: v }))}
              placeholder="13:50"
            />
            <Input
              label="Closing Time"
              value={timingForm.closing_time}
              onChangeText={(v) => setTimingForm((f) => ({ ...f, closing_time: v }))}
              placeholder="14:00"
            />
          </View>
        </Card>
      )}

      {/* MODAL: ADD / EDIT HOLIDAY */}
      <ModalDialog
        visible={holidayModalOpen}
        title={editingHoliday ? 'Edit Holiday' : 'Add Holiday'}
        onClose={() => setHolidayModalOpen(false)}
        footer={
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
            <Button label="Cancel" variant="ghost" onPress={() => setHolidayModalOpen(false)} />
            <Button
              label={editingHoliday ? 'Save Changes' : 'Create Holiday'}
              variant="primary"
              loading={savingHoliday}
              onPress={handleSaveHoliday}
            />
          </View>
        }
      >
        <View style={{ gap: 12 }}>
          <Input
            label="Holiday Name"
            value={holName}
            onChangeText={setHolName}
            placeholder="e.g., Republic Day"
          />
          <View>
            <Text style={[styles.fieldLabel, { color: colours.textSecondary }]}>Category</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {HOLIDAY_CATEGORIES.filter((c) => c !== 'ALL').map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setHolCategory(c)}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: holCategory === c ? colours.primary : colours.surfaceAlt,
                      borderColor: holCategory === c ? colours.primary : colours.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      color: holCategory === c ? '#FFFFFF' : colours.textSecondary,
                    }}
                  >
                    {c}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
          <Input
            label="Start Date (YYYY-MM-DD)"
            value={holStart}
            onChangeText={setHolStart}
            placeholder="2026-01-26"
          />
          <Input
            label="End Date (YYYY-MM-DD)"
            value={holEnd}
            onChangeText={setHolEnd}
            placeholder="2026-01-26"
          />
          <View>
            <Text style={[styles.fieldLabel, { color: colours.textSecondary }]}>Badge Colour</Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {HOLIDAY_COLOURS.map((col) => (
                <Pressable
                  key={col}
                  onPress={() => setHolColour(col)}
                  style={[
                    styles.swatch,
                    {
                      backgroundColor: col,
                      borderWidth: holColour === col ? 3 : 0,
                      borderColor: colours.text,
                    },
                  ]}
                />
              ))}
            </View>
          </View>
          <View>
            <Text style={[styles.fieldLabel, { color: colours.textSecondary }]}>Applies To</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['ALL', 'CLASSES', 'DEPARTMENTS'] as const).map((sc) => (
                <Pressable
                  key={sc}
                  onPress={() => setHolScope(sc)}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: holScope === sc ? colours.primary : colours.surfaceAlt,
                      borderColor: holScope === sc ? colours.primary : colours.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      color: holScope === sc ? '#FFFFFF' : colours.textSecondary,
                    }}
                  >
                    {sc}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable
              onPress={() => setHolNotifyParents((v) => !v)}
              style={[
                styles.filterChip,
                {
                  backgroundColor: holNotifyParents ? colours.primarySoft : colours.surfaceAlt,
                  borderColor: holNotifyParents ? colours.primary : colours.border,
                },
              ]}
            >
              <Text style={{ fontSize: 12, color: colours.text }}>
                {holNotifyParents ? '✓ Notify Parents' : 'Notify Parents'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setHolNotifyStaff((v) => !v)}
              style={[
                styles.filterChip,
                {
                  backgroundColor: holNotifyStaff ? colours.primarySoft : colours.surfaceAlt,
                  borderColor: holNotifyStaff ? colours.primary : colours.border,
                },
              ]}
            >
              <Text style={{ fontSize: 12, color: colours.text }}>
                {holNotifyStaff ? '✓ Notify Staff' : 'Notify Staff'}
              </Text>
            </Pressable>
          </View>
          <Input
            label="Description (optional)"
            value={holDesc}
            onChangeText={setHolDesc}
            placeholder="Optional notes for parents and staff"
          />
        </View>
      </ModalDialog>

      {/* MODAL: CSV IMPORT */}
      <ModalDialog
        visible={importModalOpen}
        title="Import Holidays from CSV"
        onClose={() => setImportModalOpen(false)}
        footer={
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
            <Button label="Cancel" variant="ghost" onPress={() => setImportModalOpen(false)} />
            <Button
              label="Import Holidays"
              variant="primary"
              loading={importingCsv}
              onPress={handleImportCsv}
            />
          </View>
        }
      >
        <View style={{ gap: 10 }}>
          <Text style={{ fontSize: 12, color: colours.textSecondary }}>
            Format: name,category,startDate,endDate,description
          </Text>
          <Input
            label="CSV Rows"
            value={csvText}
            onChangeText={setCsvText}
            multiline
            numberOfLines={6}
          />
        </View>
      </ModalDialog>

      {/* MODAL: SPECIAL WORKING DAY */}
      <ModalDialog
        visible={specialModalOpen}
        title={editingSpecial ? 'Edit Special Working Day' : 'Add Special Working Day'}
        onClose={() => setSpecialModalOpen(false)}
        footer={
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
            <Button label="Cancel" variant="ghost" onPress={() => setSpecialModalOpen(false)} />
            <Button
              label="Save"
              variant="primary"
              loading={savingSpecial}
              onPress={handleSaveSpecialDay}
            />
          </View>
        }
      >
        <View style={{ gap: 12 }}>
          <Input
            label="Title"
            value={specTitle}
            onChangeText={setSpecTitle}
            placeholder="e.g., Parent-Teacher Meeting"
          />
          <Input
            label="Date (YYYY-MM-DD)"
            value={specDate}
            onChangeText={setSpecDate}
            placeholder="2026-10-17"
          />
          <Input
            label="Working Hours"
            value={specHours}
            onChangeText={setSpecHours}
            placeholder="09:00 - 13:00"
          />
          <Input
            label="Reason (optional)"
            value={specReason}
            onChangeText={setSpecReason}
            placeholder="Term 1 progress review"
          />
        </View>
      </ModalDialog>

      {/* MODAL: VACATION */}
      <ModalDialog
        visible={vacationModalOpen}
        title={editingVacation ? 'Edit Vacation' : 'Add Vacation'}
        onClose={() => setVacationModalOpen(false)}
        footer={
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
            <Button label="Cancel" variant="ghost" onPress={() => setVacationModalOpen(false)} />
            <Button
              label="Save"
              variant="primary"
              loading={savingVacation}
              onPress={handleSaveVacation}
            />
          </View>
        }
      >
        <View style={{ gap: 12 }}>
          <Input
            label="Vacation Name"
            value={vacName}
            onChangeText={setVacName}
            placeholder="e.g., Summer Vacation 2026"
          />
          <View>
            <Text style={[styles.fieldLabel, { color: colours.textSecondary }]}>Type</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {VACATION_TYPES.map((vt) => (
                <Pressable
                  key={vt}
                  onPress={() => setVacType(vt)}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: vacType === vt ? colours.primary : colours.surfaceAlt,
                      borderColor: vacType === vt ? colours.primary : colours.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      color: vacType === vt ? '#FFFFFF' : colours.textSecondary,
                    }}
                  >
                    {vt}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
          <Input
            label="Start Date (YYYY-MM-DD)"
            value={vacStart}
            onChangeText={setVacStart}
            placeholder="2026-05-15"
          />
          <Input
            label="End Date (YYYY-MM-DD)"
            value={vacEnd}
            onChangeText={setVacEnd}
            placeholder="2026-06-25"
          />
          <Input
            label="Description (optional)"
            value={vacDesc}
            onChangeText={setVacDesc}
            placeholder="Optional note"
          />
        </View>
      </ModalDialog>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SPACING.md,
  },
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
  pageTitle: {
    ...TYPOGRAPHY.title,
    fontFamily: FONT_FAMILY.bold,
  },
  pageSubtitle: {
    ...TYPOGRAPHY.caption,
    marginTop: 2,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    justifyContent: 'space-between',
  },
  tabBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tabChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  tabLabel: {
    fontSize: 13,
    fontFamily: FONT_FAMILY.semibold,
  },
  calToolbar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  navArrow: {
    width: 34,
    height: 34,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthHeading: {
    fontSize: 17,
    fontFamily: FONT_FAMILY.bold,
    minWidth: 150,
    textAlign: 'center',
  },
  modeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
    marginTop: 12,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  weekHeader: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  weekHeaderText: {
    width: '14.285%',
    textAlign: 'center',
    fontSize: 12,
    fontFamily: FONT_FAMILY.semibold,
  },
  monthGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCellEmpty: {
    width: '14.285%',
    minHeight: 74,
  },
  dayCell: {
    width: '14.285%',
    minHeight: 74,
    borderWidth: 1,
    padding: 6,
    justifyContent: 'space-between',
  },
  dayNum: {
    fontSize: 13,
    fontFamily: FONT_FAMILY.semibold,
  },
  dotRow: {
    flexDirection: 'row',
    gap: 4,
    flexWrap: 'wrap',
  },
  cellDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  cellTag: {
    fontSize: 10,
    fontFamily: FONT_FAMILY.medium,
  },
  weekGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: SPACING.md,
  },
  weekCard: {
    flex: 1,
    minWidth: 110,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: 10,
    gap: 6,
  },
  yearGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: SPACING.md,
  },
  yearCard: {
    width: '23.5%',
    minWidth: 145,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontFamily: FONT_FAMILY.bold,
  },
  agendaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: 10,
  },
  colourDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  cellTitle: {
    fontSize: 14,
    fontFamily: FONT_FAMILY.semibold,
  },
  cellSub: {
    fontSize: 12,
  },
  cellText: {
    fontSize: 13,
  },
  iconBtn: {
    padding: 6,
  },
  filterBar: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  filterChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  workingDayRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: 12,
  },
  fieldLabel: {
    fontSize: 12,
    fontFamily: FONT_FAMILY.medium,
    marginBottom: 6,
  },
  swatch: {
    width: 28,
    height: 28,
    borderRadius: 14,
  },
});
