import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Archive,
  Bell,
  CheckCheck,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Mail,
  Megaphone,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Settings,
  Smartphone,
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

type NotifTab = 'inbox' | 'overview' | 'composer' | 'announcements' | 'templates' | 'deliveries';

function statusTone(status: string): BadgeTone {
  switch (String(status || '').toUpperCase()) {
    case 'DELIVERED':
    case 'READ':
    case 'SENT':
    case 'PUBLISHED':
      return 'success';
    case 'QUEUED':
    case 'PROCESSING':
    case 'SCHEDULED':
    case 'DRAFT':
      return 'warning';
    case 'FAILED':
    case 'CANCELLED':
    case 'URGENT':
    case 'HIGH':
      return 'danger';
    default:
      return 'primary';
  }
}

function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  const escape = (cell: string | number) => {
    const str = String(cell ?? '');
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function NotificationsScreen() {
  const { theme } = useTheme();
  const { isMobile, isTablet } = useResponsive();
  const { token } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();

  const [activeTab, setActiveTab] = useState<NotifTab>('inbox');
  const [composeModalOpen, setComposeModalOpen] = useState(false);
  const [annModalOpen, setAnnModalOpen] = useState(false);
  const [tplModalOpen, setTplModalOpen] = useState(false);
  const [prefModalOpen, setPrefModalOpen] = useState(false);

  const [campForm, setCampForm] = useState({
    title: '',
    message: '',
    priority: 'NORMAL',
    targetAudience: 'ENTIRE_SCHOOL',
    channels: ['IN_APP'] as string[],
    isSensitive: false,
  });
  const [annForm, setAnnForm] = useState({ title: '', description: '', priority: 'NORMAL', targetAudience: 'ENTIRE_SCHOOL', publishNow: true });
  const [tplForm, setTplForm] = useState({ name: '', channel: 'IN_APP', language: 'en', subject: '', body: '' });
  const [prefForm, setPrefForm] = useState({ inAppEnabled: true, pushEnabled: true, emailEnabled: true, smsEnabled: true, preferredLanguage: 'en', quietHoursStart: '', quietHoursEnd: '' });
  const [submitting, setSubmitting] = useState(false);

  // Queries
  const inboxQuery = useQuery({ queryKey: ['notifications', 'inbox'], queryFn: () => apiRequest<any>('/notifications', { token }), enabled: !!token });
  const unreadQuery = useQuery({ queryKey: ['notifications', 'unread'], queryFn: () => apiRequest<any>('/notifications/unread-count', { token }), enabled: !!token });
  const dashboardQuery = useQuery({ queryKey: ['notifications', 'dashboard'], queryFn: () => apiRequest<any>('/school/notifications/dashboard', { token }), enabled: !!token });
  const campaignsQuery = useQuery({ queryKey: ['notifications', 'campaigns'], queryFn: () => apiRequest<any>('/school/notifications/campaigns', { token }), enabled: !!token });
  const announcementsQuery = useQuery({ queryKey: ['notifications', 'announcements'], queryFn: () => apiRequest<any>('/school/notifications/announcements', { token }), enabled: !!token });
  const templatesQuery = useQuery({ queryKey: ['notifications', 'templates'], queryFn: () => apiRequest<any>('/school/notifications/templates', { token }), enabled: !!token });
  const deliveriesQuery = useQuery({ queryKey: ['notifications', 'deliveries'], queryFn: () => apiRequest<any>('/school/notifications/deliveries', { token }), enabled: !!token });

  const invalidateNotifs = () => qc.invalidateQueries({ queryKey: ['notifications'] });

  const inbox: any[] = inboxQuery.data?.notifications || [];
  const unreadCount = unreadQuery.data?.unreadCount || 0;
  const stats = dashboardQuery.data?.stats || {};
  const channelPerformance: any[] = dashboardQuery.data?.channelPerformance || [];
  const campaigns: any[] = campaignsQuery.data?.campaigns || [];
  const announcements: any[] = announcementsQuery.data?.announcements || [];
  const templates: any[] = templatesQuery.data?.templates || [];
  const deliveries: any[] = deliveriesQuery.data?.deliveries || [];

  const handleMarkRead = async (id: string) => {
    await apiRequest(`/notifications/${id}/read`, { method: 'POST', token });
    invalidateNotifs();
  };

  const handleMarkAllRead = async () => {
    await apiRequest('/notifications/read-all', { method: 'POST', token });
    toast.show({ type: 'success', title: 'All Marked as Read' });
    invalidateNotifs();
  };

  const handleArchive = async (id: string) => {
    await apiRequest(`/notifications/${id}/archive`, { method: 'POST', token });
    invalidateNotifs();
  };

  const handleSendCampaign = async () => {
    if (!campForm.title.trim() || !campForm.message.trim()) {
      toast.show({ type: 'error', title: 'Missing fields', message: 'Title and message are required.' });
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/school/notifications/campaigns', { method: 'POST', token, body: { ...campForm, sendNow: true } });
      toast.show({ type: 'success', title: 'Notification Sent' });
      setComposeModalOpen(false);
      setCampForm({ title: '', message: '', priority: 'NORMAL', targetAudience: 'ENTIRE_SCHOOL', channels: ['IN_APP'], isSensitive: false });
      invalidateNotifs();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not send notification.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateAnnouncement = async () => {
    if (!annForm.title.trim() || !annForm.description.trim()) return;
    setSubmitting(true);
    try {
      await apiRequest('/school/notifications/announcements', { method: 'POST', token, body: annForm });
      toast.show({ type: 'success', title: 'Announcement Published' });
      setAnnModalOpen(false);
      setAnnForm({ title: '', description: '', priority: 'NORMAL', targetAudience: 'ENTIRE_SCHOOL', publishNow: true });
      invalidateNotifs();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not publish announcement.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveTemplate = async () => {
    if (!tplForm.name.trim() || !tplForm.body.trim()) return;
    setSubmitting(true);
    try {
      await apiRequest('/school/notifications/templates', { method: 'POST', token, body: tplForm });
      toast.show({ type: 'success', title: 'Template Saved' });
      setTplModalOpen(false);
      setTplForm({ name: '', channel: 'IN_APP', language: 'en', subject: '', body: '' });
      invalidateNotifs();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not save template.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSavePrefs = async () => {
    setSubmitting(true);
    try {
      await apiRequest('/notifications/preferences', {
        method: 'PATCH',
        token,
        body: {
          ...prefForm,
          quietHoursStart: prefForm.quietHoursStart || null,
          quietHoursEnd: prefForm.quietHoursEnd || null,
        },
      });
      toast.show({ type: 'success', title: 'Preferences Updated' });
      setPrefModalOpen(false);
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Failed', message: err?.message || 'Could not update preferences.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetryDelivery = async (id: string) => {
    try {
      await apiRequest(`/school/notifications/deliveries/${id}/retry`, { method: 'POST', token });
      toast.show({ type: 'success', title: 'Delivery Queued for Retry' });
      invalidateNotifs();
    } catch (err: any) {
      toast.show({ type: 'error', title: 'Retry Failed', message: err?.message || 'Cannot retry delivery.' });
    }
  };

  const tabs: { key: NotifTab; label: string }[] = [
    { key: 'inbox', label: `Inbox (${unreadCount})` },
    { key: 'overview', label: 'Analytics' },
    { key: 'composer', label: 'Campaigns' },
    { key: 'announcements', label: 'Announcements' },
    { key: 'templates', label: 'Templates' },
    { key: 'deliveries', label: 'Delivery Queue' },
  ];

  const cardWidth = isMobile ? '100%' : isTablet ? '48%' : '23.5%';

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: isMobile ? SPACING.md : SPACING.xl, gap: SPACING.lg }}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 240 }}>
          <Text style={[TYPOGRAPHY.h2, { color: theme.text }]}>Notifications & Communication</Text>
          <Text style={[TYPOGRAPHY.bodySmall, { color: theme.textMuted, marginTop: 4 }]}>
            In-app notification center, multi-channel broadcasts, announcements, multilingual templates, delivery queue, and preferences.
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Button title="Compose" icon={<Send size={16} color="#fff" />} onPress={() => setComposeModalOpen(true)} />
          <Button title="Announcement" variant="secondary" icon={<Megaphone size={16} color={theme.text} />} onPress={() => setAnnModalOpen(true)} />
          <Button title="Preferences" variant="outline" icon={<Settings size={16} color={theme.primary} />} onPress={() => setPrefModalOpen(true)} />
        </View>
      </View>

      {/* KPI Cards */}
      {dashboardQuery.isLoading ? (
        <View style={styles.kpiGrid}>
          {[1, 2, 3, 4].map((i) => <View key={i} style={{ width: cardWidth }}><Skeleton height={92} /></View>)}
        </View>
      ) : (
        <View style={styles.kpiGrid}>
          <View style={{ width: cardWidth }}><StatCard title="Total Sent" value={String(stats.totalSent ?? 0)} icon={<Send size={18} color={theme.primary} />} tone="primary" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Delivered" value={String(stats.delivered ?? 0)} icon={<CheckCircle2 size={18} color={theme.success} />} tone="success" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Pending" value={String(stats.pending ?? 0)} icon={<Clock size={18} color={theme.warning} />} tone="warning" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Failed" value={String(stats.failed ?? 0)} icon={<AlertTriangle size={18} color={theme.danger} />} tone="danger" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Read" value={String(stats.readCount ?? 0)} icon={<CheckCheck size={18} color={theme.success} />} tone="teal" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Unread (In-App)" value={String(stats.unreadCount ?? 0)} icon={<Bell size={18} color={theme.warning} />} tone="warning" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Scheduled" value={String(stats.scheduledCount ?? 0)} icon={<Clock size={18} color={theme.primary} />} tone="purple" /></View>
          <View style={{ width: cardWidth }}><StatCard title="Cancelled" value={String(stats.cancelled ?? 0)} icon={<Archive size={18} color={theme.danger} />} tone="danger" /></View>
        </View>
      )}

      {/* Tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: SPACING.sm }}>
        {tabs.map((t) => {
          const active = activeTab === t.key;
          return (
            <Pressable key={t.key} onPress={() => setActiveTab(t.key)} style={[styles.tabPill, { backgroundColor: active ? theme.primary : theme.surface, borderColor: active ? theme.primary : theme.border }]}>
              <Text style={{ fontFamily: FONT_FAMILY.semiBold, fontSize: 13, color: active ? '#FFFFFF' : theme.text }}>{t.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* INBOX */}
      {activeTab === 'inbox' && (
        <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
          <View style={styles.sectionHeader}>
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>My Notification Inbox</Text>
            {unreadCount > 0 && <Button title="Mark All Read" size="sm" variant="outline" onPress={handleMarkAllRead} />}
          </View>
          {inbox.length === 0 ? (
            <EmptyState title="Inbox is clear" description="New school alerts, announcements, and reminders will appear here." />
          ) : (
            inbox.map((n) => (
              <View key={n.id} style={[styles.listRow, { borderColor: n.read_at ? theme.border : theme.primary, backgroundColor: n.read_at ? theme.surface : theme.surfaceMuted, flexWrap: 'wrap', gap: SPACING.sm }]}>
                <View style={{ flex: 1, minWidth: 200 }}>
                  <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{n.title}</Text>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>{n.body}</Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Badge label={n.read_at ? 'READ' : 'UNREAD'} tone={n.read_at ? 'neutral' : 'primary'} />
                  {!n.read_at && <Button title="Read" size="sm" variant="outline" onPress={() => handleMarkRead(n.id)} />}
                  <Button title="Archive" size="sm" variant="ghost" onPress={() => handleArchive(n.id)} />
                </View>
              </View>
            ))
          )}
        </Card>
      )}

      {/* ANALYTICS */}
      {activeTab === 'overview' && (
        <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
          <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Channel Delivery Performance</Text>
          {channelPerformance.length === 0 ? (
            <EmptyState title="No delivery data yet" description="Send a notification campaign to track channel performance." />
          ) : (
            channelPerformance.map((cp) => (
              <View key={cp.channel} style={[styles.listRow, { borderColor: theme.border }]}>
                <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{cp.channel}</Text>
                <Text style={{ fontSize: 13, color: theme.textMuted }}>
                  Total: {cp.total} • Success: {cp.success_count} • Failed: {cp.failed_count}
                </Text>
              </View>
            ))
          )}
        </Card>
      )}

      {/* CAMPAIGNS */}
      {activeTab === 'composer' && (
        <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
          <View style={styles.sectionHeader}>
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Notification Campaigns</Text>
            <Button title="Compose" size="sm" icon={<Plus size={14} color="#fff" />} onPress={() => setComposeModalOpen(true)} />
          </View>
          {campaigns.length === 0 ? (
            <EmptyState title="No campaigns sent" description="Compose a multi-channel notification for parents, students, or staff." />
          ) : (
            campaigns.map((c) => (
              <View key={c.id} style={[styles.listRow, { borderColor: theme.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{c.title}</Text>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>{c.target_audience} • {c.total_recipients} recipients</Text>
                </View>
                <Badge label={c.status} tone={statusTone(c.status)} />
              </View>
            ))
          )}
        </Card>
      )}

      {/* ANNOUNCEMENTS */}
      {activeTab === 'announcements' && (
        <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
          <View style={styles.sectionHeader}>
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>School Announcements</Text>
            <Button title="New Announcement" size="sm" icon={<Plus size={14} color="#fff" />} onPress={() => setAnnModalOpen(true)} />
          </View>
          {announcements.length === 0 ? (
            <EmptyState title="No announcements" description="Publish school-wide notices, holidays, and event circulars." />
          ) : (
            announcements.map((a) => (
              <View key={a.id} style={[styles.listRow, { borderColor: theme.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{a.title}</Text>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>{a.description}</Text>
                </View>
                <Badge label={a.status} tone={statusTone(a.status)} />
              </View>
            ))
          )}
        </Card>
      )}

      {/* TEMPLATES */}
      {activeTab === 'templates' && (
        <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
          <View style={styles.sectionHeader}>
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Multilingual Templates (EN / HI / PA)</Text>
            <Button title="Add Template" size="sm" icon={<Plus size={14} color="#fff" />} onPress={() => setTplModalOpen(true)} />
          </View>
          {templates.length === 0 ? (
            <EmptyState title="No templates" description="Create reusable notification templates with {{variable}} placeholders." />
          ) : (
            templates.map((t) => (
              <View key={t.id} style={[styles.listRow, { borderColor: theme.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{t.name} ({t.channel} • {t.language.toUpperCase()})</Text>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>{t.body}</Text>
                </View>
                <Badge label={`v${t.version}`} tone="primary" />
              </View>
            ))
          )}
        </Card>
      )}

      {/* DELIVERY QUEUE */}
      {activeTab === 'deliveries' && (
        <Card style={{ padding: SPACING.lg, gap: SPACING.md }}>
          <View style={styles.sectionHeader}>
            <Text style={[TYPOGRAPHY.h4, { color: theme.text }]}>Delivery Queue & Logs</Text>
            <Button
              title="Export CSV"
              size="sm"
              variant="outline"
              icon={<Download size={14} color={theme.primary} />}
              onPress={() =>
                downloadCsv(
                  'notification-deliveries.csv',
                  ['Title', 'Recipient', 'Channel', 'Status', 'Retries'],
                  deliveries.map((d) => [d.title, d.recipient_name || d.user_id, d.channel, d.status, d.retry_count]),
                )
              }
            />
          </View>
          {deliveries.length === 0 ? (
            <EmptyState title="No deliveries logged" description="Delivery attempts across In-App, Push, Email, and SMS appear here." />
          ) : (
            deliveries.slice(0, 60).map((d) => (
              <View key={d.id} style={[styles.listRow, { borderColor: theme.border, flexWrap: 'wrap', gap: SPACING.sm }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: FONT_FAMILY.semiBold, color: theme.text }}>{d.title} • {d.recipient_name || 'User'}</Text>
                  <Text style={{ fontSize: 12, color: theme.textMuted }}>{d.channel} {d.error_message ? `• ${d.error_message}` : ''}</Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Badge label={d.status} tone={statusTone(d.status)} />
                  {d.status === 'FAILED' && <Button title="Retry" size="sm" variant="outline" onPress={() => handleRetryDelivery(d.id)} />}
                </View>
              </View>
            ))
          )}
        </Card>
      )}

      {/* COMPOSE MODAL */}
      <ModalDialog visible={composeModalOpen} title="Compose Notification" onClose={() => setComposeModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Title" value={campForm.title} onChangeText={(v) => setCampForm((p) => ({ ...p, title: v }))} />
          <Input label={`Message (${campForm.message.length} chars)`} multiline numberOfLines={3} value={campForm.message} onChangeText={(v) => setCampForm((p) => ({ ...p, message: v }))} />
          <Text style={styles.selectLabel(theme.text)}>Channels</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {['IN_APP', 'PUSH', 'EMAIL', 'SMS'].map((ch) => {
              const selected = campForm.channels.includes(ch);
              return (
                <Pressable
                  key={ch}
                  onPress={() =>
                    setCampForm((p) => ({
                      ...p,
                      channels: selected ? p.channels.filter((x) => x !== ch) : [...p.channels, ch],
                    }))
                  }
                  style={[styles.chip, { borderColor: selected ? theme.primary : theme.border, backgroundColor: selected ? theme.primaryLight : theme.surface }]}
                >
                  <Text style={{ fontSize: 12, color: theme.text }}>{ch}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setComposeModalOpen(false)} />
            <Button title={submitting ? 'Sending...' : 'Send Now'} onPress={handleSendCampaign} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      {/* ANNOUNCEMENT MODAL */}
      <ModalDialog visible={annModalOpen} title="Create Announcement" onClose={() => setAnnModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Title" value={annForm.title} onChangeText={(v) => setAnnForm((p) => ({ ...p, title: v }))} />
          <Input label="Description" multiline numberOfLines={3} value={annForm.description} onChangeText={(v) => setAnnForm((p) => ({ ...p, description: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setAnnModalOpen(false)} />
            <Button title={submitting ? 'Publishing...' : 'Publish Announcement'} onPress={handleCreateAnnouncement} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      {/* TEMPLATE MODAL */}
      <ModalDialog visible={tplModalOpen} title="Save Notification Template" onClose={() => setTplModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <Input label="Template Name" value={tplForm.name} onChangeText={(v) => setTplForm((p) => ({ ...p, name: v }))} />
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {(['en', 'hi', 'pa'] as const).map((lang) => (
              <Pressable key={lang} onPress={() => setTplForm((p) => ({ ...p, language: lang }))} style={[styles.chip, { borderColor: tplForm.language === lang ? theme.primary : theme.border, backgroundColor: tplForm.language === lang ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>{lang.toUpperCase()}</Text>
              </Pressable>
            ))}
          </View>
          <Input label="Body (supports {{name}} variables)" multiline numberOfLines={3} value={tplForm.body} onChangeText={(v) => setTplForm((p) => ({ ...p, body: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setTplModalOpen(false)} />
            <Button title={submitting ? 'Saving...' : 'Save Template'} onPress={handleSaveTemplate} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>

      {/* PREFERENCES MODAL */}
      <ModalDialog visible={prefModalOpen} title="My Notification Preferences" onClose={() => setPrefModalOpen(false)}>
        <View style={{ gap: SPACING.md }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {(['en', 'hi', 'pa'] as const).map((lang) => (
              <Pressable key={lang} onPress={() => setPrefForm((p) => ({ ...p, preferredLanguage: lang }))} style={[styles.chip, { borderColor: prefForm.preferredLanguage === lang ? theme.primary : theme.border, backgroundColor: prefForm.preferredLanguage === lang ? theme.primaryLight : theme.surface }]}>
                <Text style={{ fontSize: 12, color: theme.text }}>Lang: {lang.toUpperCase()}</Text>
              </Pressable>
            ))}
          </View>
          <Input label="Quiet Hours Start (HH:MM, optional)" placeholder="22:00" value={prefForm.quietHoursStart} onChangeText={(v) => setPrefForm((p) => ({ ...p, quietHoursStart: v }))} />
          <Input label="Quiet Hours End (HH:MM, optional)" placeholder="07:00" value={prefForm.quietHoursEnd} onChangeText={(v) => setPrefForm((p) => ({ ...p, quietHoursEnd: v }))} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm }}>
            <Button title="Cancel" variant="ghost" onPress={() => setPrefModalOpen(false)} />
            <Button title={submitting ? 'Saving...' : 'Save Preferences'} onPress={handleSavePrefs} disabled={submitting} />
          </View>
        </View>
      </ModalDialog>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: SPACING.md },
  headerActions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md },
  tabPill: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, borderRadius: RADIUS.full, borderWidth: 1 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: SPACING.sm },
  listRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: SPACING.sm, paddingHorizontal: SPACING.md, borderRadius: RADIUS.md, borderWidth: 1 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: RADIUS.md, borderWidth: 1 },
  selectLabel: (color: string) => ({ fontFamily: FONT_FAMILY.semiBold, fontSize: 12, color }) as any,
});
