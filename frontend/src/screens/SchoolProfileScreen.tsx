import React, { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  Calendar,
  CheckCircle2,
  Eye,
  Globe,
  MapPin,
  Palette,
  Phone,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react-native';
import { Badge, Button, Card, Input, Skeleton, useToast } from '../components/ui';
import { DEFAULT_THEME, THEME_PRESETS, ThemeColors } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useResponsive } from '../hooks/useResponsive';
import { apiRequest } from '../services/api';
import { FONT_FAMILY, RADIUS, SPACING, TYPOGRAPHY } from '../theme/tokens';

type ProfileTab =
  | 'general'
  | 'branding'
  | 'contact'
  | 'address'
  | 'academic'
  | 'domain'
  | 'preview';

const TABS: { key: ProfileTab; label: string; icon: (c: string) => React.ReactNode }[] = [
  { key: 'general', label: 'General', icon: (c) => <Building2 size={15} color={c} /> },
  { key: 'branding', label: 'Branding', icon: (c) => <Palette size={15} color={c} /> },
  { key: 'contact', label: 'Contact', icon: (c) => <Phone size={15} color={c} /> },
  { key: 'address', label: 'Address', icon: (c) => <MapPin size={15} color={c} /> },
  { key: 'academic', label: 'Academic', icon: (c) => <Calendar size={15} color={c} /> },
  { key: 'domain', label: 'Domain', icon: (c) => <Globe size={15} color={c} /> },
  { key: 'preview', label: 'Preview', icon: (c) => <Eye size={15} color={c} /> },
];

const SCHOOL_CATEGORIES = [
  'Play School',
  'Pre-Primary School',
  'Primary School',
  'Middle School',
  'Secondary School',
  'Senior Secondary School',
  'K-12 School',
];

const SCHOOL_TYPES = ['Private', 'Government', 'Government Aided', 'International', 'Other'];
const WORKING_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

interface FullProfileResponse {
  general: {
    id: string;
    name: string;
    officialName: string;
    shortName: string;
    code: string;
    slug: string;
    registrationNo: string;
    affiliationBoard: string;
    affiliationNo: string;
    category: string;
    schoolType: string;
    establishedYear: string;
    description: string;
    website: string;
    email: string;
    phone: string;
  };
  branding: {
    logoUrl: string;
    faviconUrl: string;
    loginIllustrationUrl: string;
    themeConfig: Partial<ThemeColors>;
  };
  contact: {
    official_email?: string;
    admission_email?: string;
    principal_name?: string;
    principal_contact?: string;
    reception_contact?: string;
    support_email?: string;
    emergency_contact?: string;
  } | null;
  address: {
    country?: string;
    state?: string;
    district?: string;
    city?: string;
    area?: string;
    full_address?: string;
    postal_code?: string;
    latitude?: string;
    longitude?: string;
  } | null;
  academic: {
    current_session?: string;
    session_start?: string;
    session_end?: string;
    working_days?: string[];
    opening_time?: string;
    closing_time?: string;
    language?: string;
    timezone?: string;
    date_format?: string;
    currency?: string;
  } | null;
  domains: {
    slug: string;
    subdomain: string;
    customDomains: { id: string; domain: string; is_verified: boolean }[];
  };
}

export function SchoolProfileScreen() {
  const { token } = useAuth();
  const { theme, applyTheme } = useTheme();
  const { showToast } = useToast();
  const { isMobile } = useResponsive();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<ProfileTab>('general');
  const [saving, setSaving] = useState(false);

  // General state
  const [name, setName] = useState('');
  const [officialName, setOfficialName] = useState('');
  const [shortName, setShortName] = useState('');
  const [registrationNo, setRegistrationNo] = useState('');
  const [affiliationBoard, setAffiliationBoard] = useState('');
  const [affiliationNo, setAffiliationNo] = useState('');
  const [category, setCategory] = useState('');
  const [schoolType, setSchoolType] = useState('');
  const [establishedYear, setEstablishedYear] = useState('');
  const [description, setDescription] = useState('');
  const [website, setWebsite] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');

  // Branding state
  const [logoUrl, setLogoUrl] = useState('');
  const [faviconUrl, setFaviconUrl] = useState('');
  const [illustrationUrl, setIllustrationUrl] = useState('');
  const [brandDraft, setBrandDraft] = useState<ThemeColors>(theme);

  // Contact state
  const [officialEmail, setOfficialEmail] = useState('');
  const [admissionEmail, setAdmissionEmail] = useState('');
  const [principalName, setPrincipalName] = useState('');
  const [principalContact, setPrincipalContact] = useState('');
  const [receptionContact, setReceptionContact] = useState('');
  const [supportEmail, setSupportEmail] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');

  // Address state
  const [country, setCountry] = useState('India');
  const [stateName, setStateName] = useState('');
  const [district, setDistrict] = useState('');
  const [city, setCity] = useState('');
  const [area, setArea] = useState('');
  const [fullAddress, setFullAddress] = useState('');
  const [postalCode, setPostalCode] = useState('');

  // Academic state
  const [currentSession, setCurrentSession] = useState('2026-27');
  const [workingDays, setWorkingDays] = useState<string[]>(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
  const [openingTime, setOpeningTime] = useState('08:00');
  const [closingTime, setClosingTime] = useState('14:00');
  const [language, setLanguage] = useState('English');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [currency, setCurrency] = useState('INR');

  // Domain state
  const [slugInput, setSlugInput] = useState('');
  const [slugStatus, setSlugStatus] = useState<{ available: boolean; subdomain: string } | null>(
    null
  );

  const profileQuery = useQuery({
    queryKey: ['school-profile'],
    queryFn: () => apiRequest<FullProfileResponse>('/school/profile', {}, token),
    enabled: Boolean(token),
  });

  useEffect(() => {
    const d = profileQuery.data;
    if (!d) return;
    setName(d.general.name || '');
    setOfficialName(d.general.officialName || '');
    setShortName(d.general.shortName || '');
    setRegistrationNo(d.general.registrationNo || '');
    setAffiliationBoard(d.general.affiliationBoard || '');
    setAffiliationNo(d.general.affiliationNo || '');
    setCategory(d.general.category || '');
    setSchoolType(d.general.schoolType || '');
    setEstablishedYear(d.general.establishedYear || '');
    setDescription(d.general.description || '');
    setWebsite(d.general.website || '');
    setEmail(d.general.email || '');
    setPhone(d.general.phone || '');

    setLogoUrl(d.branding.logoUrl || '');
    setFaviconUrl(d.branding.faviconUrl || '');
    setIllustrationUrl(d.branding.loginIllustrationUrl || '');
    setBrandDraft({ ...DEFAULT_THEME, ...(d.branding.themeConfig || {}) });

    if (d.contact) {
      setOfficialEmail(d.contact.official_email || '');
      setAdmissionEmail(d.contact.admission_email || '');
      setPrincipalName(d.contact.principal_name || '');
      setPrincipalContact(d.contact.principal_contact || '');
      setReceptionContact(d.contact.reception_contact || '');
      setSupportEmail(d.contact.support_email || '');
      setEmergencyContact(d.contact.emergency_contact || '');
    }
    if (d.address) {
      setCountry(d.address.country || 'India');
      setStateName(d.address.state || '');
      setDistrict(d.address.district || '');
      setCity(d.address.city || '');
      setArea(d.address.area || '');
      setFullAddress(d.address.full_address || '');
      setPostalCode(d.address.postal_code || '');
    }
    if (d.academic) {
      setCurrentSession(d.academic.current_session || '2026-27');
      setWorkingDays(d.academic.working_days || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
      setOpeningTime(d.academic.opening_time || '08:00');
      setClosingTime(d.academic.closing_time || '14:00');
      setLanguage(d.academic.language || 'English');
      setTimezone(d.academic.timezone || 'Asia/Kolkata');
      setCurrency(d.academic.currency || 'INR');
    }
    setSlugInput(d.domains?.slug || '');
  }, [profileQuery.data]);

  async function saveGeneral() {
    setSaving(true);
    try {
      await apiRequest(
        '/school/profile',
        {
          method: 'PUT',
          body: JSON.stringify({
            name,
            officialName,
            shortName,
            registrationNo,
            affiliationBoard,
            affiliationNo,
            category,
            schoolType,
            establishedYear,
            description,
            website,
            email,
            phone,
          }),
        },
        token
      );
      await queryClient.invalidateQueries({ queryKey: ['school-profile'] });
      showToast('General school information saved!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save general info', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function saveLogo(assetType: 'logo' | 'favicon' | 'illustration', url: string) {
    setSaving(true);
    try {
      await apiRequest(
        '/school/profile/logo',
        { method: 'POST', body: JSON.stringify({ assetType, url }) },
        token
      );
      await queryClient.invalidateQueries({ queryKey: ['school-profile'] });
      showToast(`${assetType} updated!`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to update image', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function deleteLogo(assetType: 'logo' | 'favicon' | 'illustration') {
    setSaving(true);
    try {
      await apiRequest(`/school/profile/logo?assetType=${assetType}`, { method: 'DELETE' }, token);
      if (assetType === 'logo') setLogoUrl('');
      if (assetType === 'favicon') setFaviconUrl('');
      if (assetType === 'illustration') setIllustrationUrl('');
      await queryClient.invalidateQueries({ queryKey: ['school-profile'] });
      showToast(`${assetType} removed`, 'info');
    } catch (err: any) {
      showToast(err?.message || 'Failed to remove image', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function saveBranding() {
    setSaving(true);
    try {
      const payload = {
        primary: brandDraft.primary,
        primaryDark: brandDraft.primaryDark,
        primaryLight: brandDraft.primaryLight,
        headerBg: brandDraft.headerBg,
        headerText: brandDraft.headerText,
        buttonBg: brandDraft.buttonBg,
        buttonText: brandDraft.buttonText,
        background: brandDraft.background,
        text: brandDraft.text,
      };
      await apiRequest('/school/profile/branding', { method: 'PUT', body: JSON.stringify(payload) }, token);
      applyTheme(payload);
      await queryClient.invalidateQueries({ queryKey: ['school-profile'] });
      showToast('School brand colors applied & saved!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Invalid hex color or save failed', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function saveContact() {
    setSaving(true);
    try {
      await apiRequest(
        '/school/profile/contact',
        {
          method: 'PUT',
          body: JSON.stringify({
            officialEmail,
            admissionEmail,
            principalName,
            principalContact,
            receptionContact,
            supportEmail,
            emergencyContact,
          }),
        },
        token
      );
      showToast('Contact information saved!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save contact info', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function saveAddress() {
    setSaving(true);
    try {
      await apiRequest(
        '/school/profile/address',
        {
          method: 'PUT',
          body: JSON.stringify({
            country,
            state: stateName,
            district,
            city,
            area,
            fullAddress,
            postalCode,
          }),
        },
        token
      );
      showToast('Address & location saved!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save address', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function saveAcademic() {
    setSaving(true);
    try {
      await apiRequest(
        '/school/profile/academic-settings',
        {
          method: 'PUT',
          body: JSON.stringify({
            currentSession,
            workingDays,
            openingTime,
            closingTime,
            language,
            timezone,
            currency,
          }),
        },
        token
      );
      showToast('Academic settings saved!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save academic settings', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function checkSlug() {
    try {
      const res = await apiRequest<{ available: boolean; subdomain: string }>(
        '/school/domains/slug/check',
        { method: 'POST', body: JSON.stringify({ slug: slugInput }) },
        token
      );
      setSlugStatus(res);
    } catch (err: any) {
      showToast(err?.message || 'Invalid slug', 'error');
    }
  }

  async function saveSlug() {
    setSaving(true);
    try {
      const res = await apiRequest<{ slug: string; subdomain: string }>(
        '/school/domains/slug',
        { method: 'PUT', body: JSON.stringify({ slug: slugInput }) },
        token
      );
      setSlugStatus({ available: true, subdomain: res.subdomain });
      await queryClient.invalidateQueries({ queryKey: ['school-profile'] });
      showToast(`Subdomain updated: ${res.subdomain}`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not update slug', 'error');
    } finally {
      setSaving(false);
    }
  }

  function toggleWorkingDay(day: string) {
    setWorkingDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  }

  if (profileQuery.isLoading) {
    return (
      <View style={styles.page}>
        <Skeleton width="45%" height={28} />
        <Card style={{ gap: 12 }}>
          <Skeleton width="100%" height={46} />
          <Skeleton width="100%" height={46} />
          <Skeleton width="60%" height={46} />
        </Card>
      </View>
    );
  }

  return (
    <View style={styles.page}>
      <View style={styles.header}>
        <Text style={[TYPOGRAPHY.pageHeading, { color: theme.text }]}>
          School Profile &amp; Branding
        </Text>
        <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted, marginTop: 4 }]}>
          Manage your school&apos;s identity, information and brand appearance.
        </Text>
      </View>

      {/* Scrollable Tabs */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tabBar}
      >
        {TABS.map((t) => {
          const active = activeTab === t.key;
          const color = active ? theme.buttonText : theme.textMuted;
          return (
            <Pressable
              key={t.key}
              onPress={() => setActiveTab(t.key)}
              style={[
                styles.tabPill,
                {
                  backgroundColor: active ? theme.buttonBg : theme.surface,
                  borderColor: active ? theme.buttonBg : theme.border,
                },
              ]}
            >
              {t.icon(color)}
              <Text style={[styles.tabLabel, { color }]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* TAB 1: GENERAL INFORMATION */}
      {activeTab === 'general' ? (
        <Card style={styles.formCard}>
          <Text style={[TYPOGRAPHY.sectionHeading, { color: theme.text }]}>
            General School Information
          </Text>
          <View style={[styles.gridTwo, isMobile && styles.colStack]}>
            <View style={{ flex: 1 }}>
              <Input label="School Name *" value={name} onChangeText={setName} />
            </View>
            <View style={{ flex: 1 }}>
              <Input
                label="Official Name"
                value={officialName}
                onChangeText={setOfficialName}
                placeholder="Registered trust/school name"
              />
            </View>
          </View>

          <View style={[styles.gridTwo, isMobile && styles.colStack]}>
            <View style={{ flex: 1 }}>
              <Input label="Short Name" value={shortName} onChangeText={setShortName} />
            </View>
            <View style={{ flex: 1 }}>
              <Input
                label="School Code"
                value={profileQuery.data?.general.code || ''}
                editable={false}
              />
            </View>
          </View>

          <View style={[styles.gridTwo, isMobile && styles.colStack]}>
            <View style={{ flex: 1 }}>
              <Input
                label="Registration Number"
                value={registrationNo}
                onChangeText={setRegistrationNo}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Input
                label="Affiliation Board"
                value={affiliationBoard}
                onChangeText={setAffiliationBoard}
                placeholder="CBSE / ICSE / State Board"
              />
            </View>
          </View>

          <View style={[styles.gridTwo, isMobile && styles.colStack]}>
            <View style={{ flex: 1 }}>
              <Input
                label="Affiliation Number"
                value={affiliationNo}
                onChangeText={setAffiliationNo}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Input
                label="Established Year"
                value={establishedYear}
                onChangeText={setEstablishedYear}
                keyboardType="number-pad"
              />
            </View>
          </View>

          <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>School Category</Text>
          <View style={styles.chipWrap}>
            {SCHOOL_CATEGORIES.map((cat) => (
              <Pressable
                key={cat}
                onPress={() => setCategory(cat)}
                style={[
                  styles.chip,
                  {
                    borderColor: category === cat ? theme.primary : theme.border,
                    backgroundColor: category === cat ? theme.primaryLight : theme.surfaceMuted,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: category === cat ? theme.primaryDark : theme.textMuted },
                  ]}
                >
                  {cat}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>School Type</Text>
          <View style={styles.chipWrap}>
            {SCHOOL_TYPES.map((st) => (
              <Pressable
                key={st}
                onPress={() => setSchoolType(st)}
                style={[
                  styles.chip,
                  {
                    borderColor: schoolType === st ? theme.primary : theme.border,
                    backgroundColor: schoolType === st ? theme.primaryLight : theme.surfaceMuted,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: schoolType === st ? theme.primaryDark : theme.textMuted },
                  ]}
                >
                  {st}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={[styles.gridTwo, isMobile && styles.colStack]}>
            <View style={{ flex: 1 }}>
              <Input label="School Email" value={email} onChangeText={setEmail} />
            </View>
            <View style={{ flex: 1 }}>
              <Input label="Primary Contact" value={phone} onChangeText={setPhone} />
            </View>
          </View>

          <Input label="Website" value={website} onChangeText={setWebsite} placeholder="https://..." />
          <Input
            label="School Description"
            value={description}
            onChangeText={setDescription}
            multiline
            style={{ height: 84, textAlignVertical: 'top', paddingTop: 12 }}
          />

          <View style={styles.footerBtns}>
            <Button
              title="Save General Information"
              onPress={saveGeneral}
              loading={saving}
              icon={<Save size={16} color={theme.buttonText} />}
            />
          </View>
        </Card>
      ) : null}

      {/* TAB 2: SCHOOL BRANDING */}
      {activeTab === 'branding' ? (
        <View style={{ gap: SPACING.md }}>
          <Card style={styles.formCard}>
            <Text style={[TYPOGRAPHY.sectionHeading, { color: theme.text }]}>
              School Logo &amp; Media Assets
            </Text>
            <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
              Recommended logo size: 512×512px (PNG, JPG, WebP). Stored via URL / object storage.
            </Text>

            {logoUrl ? (
              <View style={styles.logoPreviewRow}>
                <Image source={{ uri: logoUrl }} style={styles.logoImg} />
                <Button
                  title="Remove Logo"
                  variant="danger"
                  onPress={() => deleteLogo('logo')}
                  icon={<Trash2 size={15} color="#FFFFFF" />}
                />
              </View>
            ) : null}

            <View style={[styles.gridTwo, isMobile && styles.colStack]}>
              <View style={{ flex: 1 }}>
                <Input
                  label="School Logo URL"
                  value={logoUrl}
                  onChangeText={setLogoUrl}
                  placeholder="https://res.cloudinary.com/.../logo.png"
                />
              </View>
              <View style={{ justifyContent: 'flex-end' }}>
                <Button
                  title="Save Logo"
                  variant="secondary"
                  onPress={() => saveLogo('logo', logoUrl)}
                  icon={<Upload size={15} color={theme.primaryDark} />}
                />
              </View>
            </View>

            <View style={[styles.gridTwo, isMobile && styles.colStack]}>
              <View style={{ flex: 1 }}>
                <Input
                  label="Favicon URL (Optional)"
                  value={faviconUrl}
                  onChangeText={setFaviconUrl}
                  placeholder="https://.../favicon.png"
                />
              </View>
              <View style={{ justifyContent: 'flex-end' }}>
                <Button
                  title="Save Favicon"
                  variant="outline"
                  onPress={() => saveLogo('favicon', faviconUrl)}
                />
              </View>
            </View>

            <View style={[styles.gridTwo, isMobile && styles.colStack]}>
              <View style={{ flex: 1 }}>
                <Input
                  label="Login Illustration URL (Optional)"
                  value={illustrationUrl}
                  onChangeText={setIllustrationUrl}
                  placeholder="https://.../campus.jpg"
                />
              </View>
              <View style={{ justifyContent: 'flex-end' }}>
                <Button
                  title="Save Illustration"
                  variant="outline"
                  onPress={() => saveLogo('illustration', illustrationUrl)}
                />
              </View>
            </View>
          </Card>

          <Card style={styles.formCard}>
            <Text style={[TYPOGRAPHY.sectionHeading, { color: theme.text }]}>
              Brand Colour Customization
            </Text>
            <View style={styles.chipWrap}>
              {THEME_PRESETS.map((preset) => (
                <Pressable
                  key={preset.name}
                  style={[
                    styles.chip,
                    { backgroundColor: theme.surfaceMuted, borderColor: theme.border },
                  ]}
                  onPress={() => {
                    const next = { ...brandDraft, ...preset.colors };
                    setBrandDraft(next);
                    applyTheme(next);
                  }}
                >
                  <View style={[styles.swatch, { backgroundColor: preset.colors.primary }]} />
                  <Text style={[styles.chipText, { color: theme.text }]}>{preset.name}</Text>
                </Pressable>
              ))}
            </View>

            <View style={[styles.gridTwo, isMobile && styles.colStack]}>
              <View style={{ flex: 1 }}>
                <Input
                  label="Primary Brand Colour"
                  value={brandDraft.primary}
                  onChangeText={(v) => setBrandDraft({ ...brandDraft, primary: v })}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Input
                  label="Header Background Colour"
                  value={brandDraft.headerBg}
                  onChangeText={(v) => setBrandDraft({ ...brandDraft, headerBg: v })}
                />
              </View>
            </View>

            <View style={[styles.gridTwo, isMobile && styles.colStack]}>
              <View style={{ flex: 1 }}>
                <Input
                  label="Header Font Colour"
                  value={brandDraft.headerText}
                  onChangeText={(v) => setBrandDraft({ ...brandDraft, headerText: v })}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Input
                  label="Button Colour"
                  value={brandDraft.buttonBg}
                  onChangeText={(v) => setBrandDraft({ ...brandDraft, buttonBg: v })}
                />
              </View>
            </View>

            <View style={[styles.gridTwo, isMobile && styles.colStack]}>
              <View style={{ flex: 1 }}>
                <Input
                  label="Button Font Colour"
                  value={brandDraft.buttonText}
                  onChangeText={(v) => setBrandDraft({ ...brandDraft, buttonText: v })}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Input
                  label="Main Font Colour"
                  value={brandDraft.text}
                  onChangeText={(v) => setBrandDraft({ ...brandDraft, text: v })}
                />
              </View>
            </View>

            <View style={styles.footerBtns}>
              <Button
                title="Reset to Default"
                variant="outline"
                onPress={() => {
                  setBrandDraft(DEFAULT_THEME);
                  applyTheme(DEFAULT_THEME);
                }}
                icon={<RotateCcw size={15} color={theme.text} />}
              />
              <Button
                title="Save Brand Colours"
                onPress={saveBranding}
                loading={saving}
                icon={<Save size={16} color={theme.buttonText} />}
              />
            </View>
          </Card>
        </View>
      ) : null}

      {/* TAB 3: CONTACT INFORMATION */}
      {activeTab === 'contact' ? (
        <Card style={styles.formCard}>
          <Text style={[TYPOGRAPHY.sectionHeading, { color: theme.text }]}>
            Contact Information
          </Text>
          <View style={[styles.gridTwo, isMobile && styles.colStack]}>
            <View style={{ flex: 1 }}>
              <Input label="Official Email" value={officialEmail} onChangeText={setOfficialEmail} />
            </View>
            <View style={{ flex: 1 }}>
              <Input
                label="Admission Email"
                value={admissionEmail}
                onChangeText={setAdmissionEmail}
              />
            </View>
          </View>
          <View style={[styles.gridTwo, isMobile && styles.colStack]}>
            <View style={{ flex: 1 }}>
              <Input label="Principal Name" value={principalName} onChangeText={setPrincipalName} />
            </View>
            <View style={{ flex: 1 }}>
              <Input
                label="Principal Contact"
                value={principalContact}
                onChangeText={setPrincipalContact}
              />
            </View>
          </View>
          <View style={[styles.gridTwo, isMobile && styles.colStack]}>
            <View style={{ flex: 1 }}>
              <Input
                label="Reception Contact"
                value={receptionContact}
                onChangeText={setReceptionContact}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Input label="Support Email" value={supportEmail} onChangeText={setSupportEmail} />
            </View>
          </View>
          <Input
            label="Emergency Contact"
            value={emergencyContact}
            onChangeText={setEmergencyContact}
          />
          <View style={styles.footerBtns}>
            <Button title="Save Contact Info" onPress={saveContact} loading={saving} />
          </View>
        </Card>
      ) : null}

      {/* TAB 4: ADDRESS & LOCATION */}
      {activeTab === 'address' ? (
        <Card style={styles.formCard}>
          <Text style={[TYPOGRAPHY.sectionHeading, { color: theme.text }]}>
            Address &amp; Location
          </Text>
          <View style={[styles.gridTwo, isMobile && styles.colStack]}>
            <View style={{ flex: 1 }}>
              <Input label="Country" value={country} onChangeText={setCountry} />
            </View>
            <View style={{ flex: 1 }}>
              <Input label="State" value={stateName} onChangeText={setStateName} />
            </View>
          </View>
          <View style={[styles.gridTwo, isMobile && styles.colStack]}>
            <View style={{ flex: 1 }}>
              <Input label="District" value={district} onChangeText={setDistrict} />
            </View>
            <View style={{ flex: 1 }}>
              <Input label="City" value={city} onChangeText={setCity} />
            </View>
          </View>
          <View style={[styles.gridTwo, isMobile && styles.colStack]}>
            <View style={{ flex: 1 }}>
              <Input label="Area / Locality" value={area} onChangeText={setArea} />
            </View>
            <View style={{ flex: 1 }}>
              <Input label="Postal Code" value={postalCode} onChangeText={setPostalCode} />
            </View>
          </View>
          <Input label="Complete Address" value={fullAddress} onChangeText={setFullAddress} />
          <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
            Preview: {[fullAddress, area, city, district, stateName, country, postalCode].filter(Boolean).join(', ') || 'No address entered yet'}
          </Text>
          <View style={styles.footerBtns}>
            <Button title="Save Address" onPress={saveAddress} loading={saving} />
          </View>
        </Card>
      ) : null}

      {/* TAB 5: ACADEMIC INFORMATION */}
      {activeTab === 'academic' ? (
        <Card style={styles.formCard}>
          <Text style={[TYPOGRAPHY.sectionHeading, { color: theme.text }]}>
            Academic &amp; Regional Settings
          </Text>
          <View style={[styles.gridTwo, isMobile && styles.colStack]}>
            <View style={{ flex: 1 }}>
              <Input
                label="Current Academic Session"
                value={currentSession}
                onChangeText={setCurrentSession}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Input label="Currency" value={currency} onChangeText={setCurrency} />
            </View>
          </View>
          <View style={[styles.gridTwo, isMobile && styles.colStack]}>
            <View style={{ flex: 1 }}>
              <Input label="Opening Time" value={openingTime} onChangeText={setOpeningTime} />
            </View>
            <View style={{ flex: 1 }}>
              <Input label="Closing Time" value={closingTime} onChangeText={setClosingTime} />
            </View>
          </View>
          <View style={[styles.gridTwo, isMobile && styles.colStack]}>
            <View style={{ flex: 1 }}>
              <Input label="Language" value={language} onChangeText={setLanguage} />
            </View>
            <View style={{ flex: 1 }}>
              <Input label="Timezone" value={timezone} onChangeText={setTimezone} />
            </View>
          </View>

          <Text style={[TYPOGRAPHY.label, { color: theme.text }]}>Working Days</Text>
          <View style={styles.chipWrap}>
            {WORKING_DAYS.map((day) => {
              const active = workingDays.includes(day);
              return (
                <Pressable
                  key={day}
                  onPress={() => toggleWorkingDay(day)}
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
                    {day}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.footerBtns}>
            <Button title="Save Academic Settings" onPress={saveAcademic} loading={saving} />
          </View>
        </Card>
      ) : null}

      {/* TAB 6: DOMAIN & WEB IDENTITY */}
      {activeTab === 'domain' ? (
        <Card style={styles.formCard}>
          <Text style={[TYPOGRAPHY.sectionHeading, { color: theme.text }]}>
            Domain &amp; Web Identity
          </Text>
          <Text style={[TYPOGRAPHY.subheading, { color: theme.textMuted }]}>
            Your school portal subdomain on Apna-School:
          </Text>
          <Badge
            label={profileQuery.data?.domains.subdomain || `${slugInput}.apnaschool.com`}
            tone="primary"
          />

          <View style={[styles.gridTwo, isMobile && styles.colStack]}>
            <View style={{ flex: 1 }}>
              <Input
                label="School URL Slug"
                value={slugInput}
                onChangeText={setSlugInput}
                autoCapitalize="none"
              />
            </View>
            <View style={{ justifyContent: 'flex-end' }}>
              <Button title="Check Availability" variant="outline" onPress={checkSlug} />
            </View>
          </View>

          {slugStatus ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <CheckCircle2
                size={16}
                color={slugStatus.available ? theme.success : theme.danger}
              />
              <Text
                style={[
                  TYPOGRAPHY.label,
                  { color: slugStatus.available ? theme.success : theme.danger },
                ]}
              >
                {slugStatus.available
                  ? `${slugStatus.subdomain} is available!`
                  : `${slugStatus.subdomain} is already taken`}
              </Text>
            </View>
          ) : null}

          <View style={styles.footerBtns}>
            <Button title="Save School Slug" onPress={saveSlug} loading={saving} />
          </View>
        </Card>
      ) : null}

      {/* TAB 7: LIVE BRAND PREVIEW */}
      {activeTab === 'preview' ? (
        <Card style={styles.formCard}>
          <Text style={[TYPOGRAPHY.sectionHeading, { color: theme.text }]}>
            Live School Brand Preview
          </Text>
          <Text style={[TYPOGRAPHY.secondary, { color: theme.textMuted }]}>
            Preview how your school name, logo, and colors appear across Header, Sidebar, and Login.
          </Text>

          <View
            style={[
              styles.previewBox,
              { borderColor: theme.border, backgroundColor: brandDraft.background },
            ]}
          >
            <View style={[styles.previewHeader, { backgroundColor: brandDraft.headerBg }]}>
              <Text style={[TYPOGRAPHY.cardHeading, { color: brandDraft.headerText }]}>
                {name || 'Your School Name'}
              </Text>
              <Badge label={currentSession} tone="primary" />
            </View>
            <View style={styles.previewContent}>
              <Text style={[TYPOGRAPHY.body, { color: brandDraft.text }]}>
                Official Portal • {affiliationBoard || 'Board'} • {city || 'India'}
              </Text>
              <Pressable
                style={[styles.previewBtn, { backgroundColor: brandDraft.buttonBg }]}
              >
                <Text style={[TYPOGRAPHY.button, { color: brandDraft.buttonText }]}>
                  Primary Action Button
                </Text>
              </Pressable>
            </View>
          </View>
        </Card>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: SPACING.lg },
  header: {},
  tabBar: { gap: 8, paddingVertical: 4 },
  tabPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  tabLabel: { fontFamily: FONT_FAMILY.semiBold, fontSize: 13 },
  formCard: { gap: SPACING.md },
  gridTwo: { flexDirection: 'row', gap: SPACING.md },
  colStack: { flexDirection: 'column' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  chipText: { fontFamily: FONT_FAMILY.medium, fontSize: 12 },
  swatch: { width: 12, height: 12, borderRadius: 6 },
  logoPreviewRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  logoImg: { width: 64, height: 64, borderRadius: RADIUS.md, backgroundColor: '#F3F4F6' },
  footerBtns: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
    flexWrap: 'wrap',
  },
  previewBox: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  previewHeader: {
    padding: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  previewContent: { padding: SPACING.lg, gap: SPACING.md },
  previewBtn: {
    height: 44,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
