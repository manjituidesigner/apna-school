const express = require('express');
const { z } = require('zod');
const { query } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const { authenticate, requireUserType } = require('../middleware/auth');

const router = express.Router();

function requireSchoolTenant(req, res, next) {
  if (!req.user?.school_id) {
    return res.status(403).json({ message: 'School tenant context is required' });
  }
  return next();
}

router.use(authenticate, requireSchoolTenant);

const hexColor = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, 'Must be a 6-digit hex color like #2563EB');

const generalProfileSchema = z.object({
  name: z.string().trim().min(2, 'School name is required').max(150),
  officialName: z.string().trim().max(180).optional().nullable(),
  shortName: z.string().trim().max(60).optional().nullable(),
  registrationNo: z.string().trim().max(80).optional().nullable(),
  affiliationBoard: z.string().trim().max(80).optional().nullable(),
  affiliationNo: z.string().trim().max(80).optional().nullable(),
  category: z.string().trim().max(60).optional().nullable(),
  schoolType: z.string().trim().max(60).optional().nullable(),
  establishedYear: z.string().trim().max(10).optional().nullable(),
  description: z.string().trim().max(1000).optional().nullable(),
  website: z.string().trim().max(200).optional().nullable(),
  email: z.string().trim().email('Invalid email').optional().or(z.literal('')).nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
});

const brandingSchema = z.object({
  primary: hexColor.optional(),
  primaryDark: hexColor.optional(),
  primaryLight: hexColor.optional(),
  headerBg: hexColor.optional(),
  headerText: hexColor.optional(),
  buttonBg: hexColor.optional(),
  buttonText: hexColor.optional(),
  background: hexColor.optional(),
  text: hexColor.optional(),
});

const contactSchema = z.object({
  officialEmail: z.string().trim().email().optional().or(z.literal('')).nullable(),
  admissionEmail: z.string().trim().email().optional().or(z.literal('')).nullable(),
  principalName: z.string().trim().max(120).optional().nullable(),
  principalContact: z.string().trim().max(30).optional().nullable(),
  receptionContact: z.string().trim().max(30).optional().nullable(),
  supportEmail: z.string().trim().email().optional().or(z.literal('')).nullable(),
  emergencyContact: z.string().trim().max(30).optional().nullable(),
});

const addressSchema = z.object({
  country: z.string().trim().min(2).default('India'),
  state: z.string().trim().max(80).optional().nullable(),
  district: z.string().trim().max(80).optional().nullable(),
  city: z.string().trim().max(80).optional().nullable(),
  area: z.string().trim().max(120).optional().nullable(),
  fullAddress: z.string().trim().max(500).optional().nullable(),
  postalCode: z.string().trim().max(20).optional().nullable(),
  latitude: z.string().trim().max(30).optional().nullable(),
  longitude: z.string().trim().max(30).optional().nullable(),
});

const academicSchema = z.object({
  currentSession: z.string().trim().min(4).max(40).default('2026-27'),
  sessionStart: z.string().optional().nullable(),
  sessionEnd: z.string().optional().nullable(),
  workingDays: z.array(z.string()).default(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']),
  openingTime: z.string().trim().max(20).default('08:00'),
  closingTime: z.string().trim().max(20).default('14:00'),
  language: z.string().trim().max(40).default('English'),
  timezone: z.string().trim().max(60).default('Asia/Kolkata'),
  dateFormat: z.string().trim().max(30).default('DD/MM/YYYY'),
  currency: z.string().trim().max(15).default('INR'),
});

function slugify(val) {
  return val
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function fetchFullProfile(schoolId) {
  const [schoolRes, contactRes, addressRes, academicRes, domainsRes] = await Promise.all([
    query(
      `SELECT id, name, official_name, short_name, code, slug, registration_no,
              affiliation_board, affiliation_no, category, school_type, established_year,
              description, website, email, phone, logo_url, favicon_url,
              login_illustration_url, theme_config, is_active
       FROM schools WHERE id = $1`,
      [schoolId]
    ),
    query(`SELECT * FROM school_contacts WHERE school_id = $1`, [schoolId]),
    query(`SELECT * FROM school_addresses WHERE school_id = $1`, [schoolId]),
    query(`SELECT * FROM school_academic_settings WHERE school_id = $1`, [schoolId]),
    query(`SELECT * FROM school_domains WHERE school_id = $1 ORDER BY is_primary DESC, created_at ASC`, [
      schoolId,
    ]),
  ]);

  const school = schoolRes.rows[0];
  if (!school) return null;
  const effectiveSlug = school.slug || slugify(school.code || school.name);

  return {
    general: {
      id: school.id,
      name: school.name,
      officialName: school.official_name || '',
      shortName: school.short_name || '',
      code: school.code,
      slug: effectiveSlug,
      registrationNo: school.registration_no || '',
      affiliationBoard: school.affiliation_board || '',
      affiliationNo: school.affiliation_no || '',
      category: school.category || '',
      schoolType: school.school_type || '',
      establishedYear: school.established_year || '',
      description: school.description || '',
      website: school.website || '',
      email: school.email || '',
      phone: school.phone || '',
      isActive: school.is_active,
    },
    branding: {
      logoUrl: school.logo_url || '',
      faviconUrl: school.favicon_url || '',
      loginIllustrationUrl: school.login_illustration_url || '',
      themeConfig: school.theme_config || {},
    },
    contact: contactRes.rows[0] || null,
    address: addressRes.rows[0] || { country: 'India' },
    academic: academicRes.rows[0] || {
      current_session: '2026-27',
      working_days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      opening_time: '08:00',
      closing_time: '14:00',
      language: 'English',
      timezone: 'Asia/Kolkata',
      date_format: 'DD/MM/YYYY',
      currency: 'INR',
    },
    domains: {
      slug: effectiveSlug,
      subdomain: `${effectiveSlug}.apnaschool.com`,
      customDomains: domainsRes.rows,
    },
  };
}

// GET /api/v1/school/profile
router.get('/profile', async (req, res) => {
  await ensureDatabaseReady();
  const profile = await fetchFullProfile(req.user.school_id);
  if (!profile) {
    return res.status(404).json({ message: 'School not found' });
  }
  return res.json(profile);
});

// PUT /api/v1/school/profile
router.put('/profile', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = generalProfileSchema.parse(req.body);
  await query(
    `UPDATE schools
     SET name = $1, official_name = $2, short_name = $3, registration_no = $4,
         affiliation_board = $5, affiliation_no = $6, category = $7, school_type = $8,
         established_year = $9, description = $10, website = $11, email = $12, phone = $13,
         updated_at = NOW()
     WHERE id = $14`,
    [
      data.name,
      data.officialName || null,
      data.shortName || null,
      data.registrationNo || null,
      data.affiliationBoard || null,
      data.affiliationNo || null,
      data.category || null,
      data.schoolType || null,
      data.establishedYear || null,
      data.description || null,
      data.website || null,
      data.email || null,
      data.phone || null,
      req.user.school_id,
    ]
  );

  const profile = await fetchFullProfile(req.user.school_id);
  return res.json(profile);
});

// POST /api/v1/school/profile/logo
router.post('/profile/logo', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { assetType, url } = z
    .object({
      assetType: z.enum(['logo', 'favicon', 'illustration']).default('logo'),
      url: z.string().trim().min(5, 'Valid image URL or data URI is required'),
    })
    .parse(req.body);

  const isDataUrl = url.startsWith('data:image/');
  if (isDataUrl && url.length > 2_800_000) {
    return res.status(400).json({ message: 'Image size must be under 2MB' });
  }
  if (!isDataUrl && !/^https?:\/\//i.test(url)) {
    return res.status(400).json({ message: 'Provide a valid http(s) URL or PNG/JPG/WebP image' });
  }

  const column =
    assetType === 'favicon'
      ? 'favicon_url'
      : assetType === 'illustration'
      ? 'login_illustration_url'
      : 'logo_url';

  await query(`UPDATE schools SET ${column} = $1, updated_at = NOW() WHERE id = $2`, [
    url,
    req.user.school_id,
  ]);

  return res.json({ assetType, url });
});

// DELETE /api/v1/school/profile/logo
router.delete('/profile/logo', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const assetType = typeof req.query.assetType === 'string' ? req.query.assetType : 'logo';
  const column =
    assetType === 'favicon'
      ? 'favicon_url'
      : assetType === 'illustration'
      ? 'login_illustration_url'
      : 'logo_url';

  await query(`UPDATE schools SET ${column} = NULL, updated_at = NOW() WHERE id = $1`, [
    req.user.school_id,
  ]);

  return res.json({ deleted: true, assetType });
});

// PUT /api/v1/school/profile/branding
router.put('/profile/branding', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const theme = brandingSchema.parse(req.body.theme || req.body);
  const { rows } = await query(
    `UPDATE schools
     SET theme_config = COALESCE(theme_config, '{}'::jsonb) || $1::jsonb,
         updated_at = NOW()
     WHERE id = $2
     RETURNING theme_config`,
    [JSON.stringify(theme), req.user.school_id]
  );
  return res.json({ themeConfig: rows[0]?.theme_config || {} });
});

// PUT /api/v1/school/profile/contact
router.put('/profile/contact', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = contactSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO school_contacts (
       school_id, official_email, admission_email, principal_name,
       principal_contact, reception_contact, support_email, emergency_contact
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (school_id) DO UPDATE SET
       official_email = EXCLUDED.official_email,
       admission_email = EXCLUDED.admission_email,
       principal_name = EXCLUDED.principal_name,
       principal_contact = EXCLUDED.principal_contact,
       reception_contact = EXCLUDED.reception_contact,
       support_email = EXCLUDED.support_email,
       emergency_contact = EXCLUDED.emergency_contact,
       updated_at = NOW()
     RETURNING *`,
    [
      req.user.school_id,
      data.officialEmail || null,
      data.admissionEmail || null,
      data.principalName || null,
      data.principalContact || null,
      data.receptionContact || null,
      data.supportEmail || null,
      data.emergencyContact || null,
    ]
  );
  return res.json({ contact: rows[0] });
});

// PUT /api/v1/school/profile/address
router.put('/profile/address', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = addressSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO school_addresses (
       school_id, country, state, district, city, area, full_address, postal_code, latitude, longitude
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (school_id) DO UPDATE SET
       country = EXCLUDED.country,
       state = EXCLUDED.state,
       district = EXCLUDED.district,
       city = EXCLUDED.city,
       area = EXCLUDED.area,
       full_address = EXCLUDED.full_address,
       postal_code = EXCLUDED.postal_code,
       latitude = EXCLUDED.latitude,
       longitude = EXCLUDED.longitude,
       updated_at = NOW()
     RETURNING *`,
    [
      req.user.school_id,
      data.country,
      data.state || null,
      data.district || null,
      data.city || null,
      data.area || null,
      data.fullAddress || null,
      data.postalCode || null,
      data.latitude || null,
      data.longitude || null,
    ]
  );
  return res.json({ address: rows[0] });
});

// PUT /api/v1/school/profile/academic-settings
router.put('/profile/academic-settings', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = academicSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO school_academic_settings (
       school_id, current_session, session_start, session_end, working_days,
       opening_time, closing_time, language, timezone, date_format, currency
     ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11)
     ON CONFLICT (school_id) DO UPDATE SET
       current_session = EXCLUDED.current_session,
       session_start = EXCLUDED.session_start,
       session_end = EXCLUDED.session_end,
       working_days = EXCLUDED.working_days,
       opening_time = EXCLUDED.opening_time,
       closing_time = EXCLUDED.closing_time,
       language = EXCLUDED.language,
       timezone = EXCLUDED.timezone,
       date_format = EXCLUDED.date_format,
       currency = EXCLUDED.currency,
       updated_at = NOW()
     RETURNING *`,
    [
      req.user.school_id,
      data.currentSession,
      data.sessionStart || null,
      data.sessionEnd || null,
      JSON.stringify(data.workingDays),
      data.openingTime,
      data.closingTime,
      data.language,
      data.timezone,
      data.dateFormat,
      data.currency,
    ]
  );
  return res.json({ academic: rows[0] });
});

// GET /api/v1/school/profile/preview
router.get('/profile/preview', async (req, res) => {
  await ensureDatabaseReady();
  const profile = await fetchFullProfile(req.user.school_id);
  return res.json({ preview: profile });
});

// GET /api/v1/school/domains
router.get('/domains', async (req, res) => {
  await ensureDatabaseReady();
  const profile = await fetchFullProfile(req.user.school_id);
  return res.json(profile?.domains || {});
});

// POST /api/v1/school/domains/slug/check
router.post('/domains/slug/check', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { slug } = z.object({ slug: z.string().min(2).max(60) }).parse(req.body);
  const cleaned = slugify(slug);
  if (!cleaned || cleaned.length < 2) {
    return res.status(400).json({ available: false, message: 'Invalid slug format' });
  }
  const existing = await query(
    `SELECT id FROM schools WHERE LOWER(slug) = LOWER($1) AND id <> $2 LIMIT 1`,
    [cleaned, req.user.school_id]
  );
  return res.json({
    slug: cleaned,
    subdomain: `${cleaned}.apnaschool.com`,
    available: existing.rows.length === 0,
  });
});

// PUT /api/v1/school/domains/slug
router.put('/domains/slug', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { slug } = z.object({ slug: z.string().min(2).max(60) }).parse(req.body);
  const cleaned = slugify(slug);
  const existing = await query(
    `SELECT id FROM schools WHERE LOWER(slug) = LOWER($1) AND id <> $2 LIMIT 1`,
    [cleaned, req.user.school_id]
  );
  if (existing.rows.length > 0) {
    return res.status(409).json({ message: 'This school slug is already taken' });
  }
  await query(`UPDATE schools SET slug = $1, updated_at = NOW() WHERE id = $2`, [
    cleaned,
    req.user.school_id,
  ]);
  return res.json({ slug: cleaned, subdomain: `${cleaned}.apnaschool.com` });
});

module.exports = router;
