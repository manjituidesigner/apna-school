const express = require('express');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const { generateApplicationNumber, generateTrackingToken } = require('../utils/admissionHelpers');

const router = express.Router();

// Lightweight IP rate limiter for public admission endpoints (30 requests / 15 min)
const publicRateMap = new Map();
function publicRateLimit(req, res, next) {
  const ip = req.ip || req.headers['x-forwarded-for'] || 'unknown';
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const entry = publicRateMap.get(ip) || { count: 0, resetAt: now + windowMs };
  if (now > entry.resetAt) {
    entry.count = 0;
    entry.resetAt = now + windowMs;
  }
  entry.count += 1;
  publicRateMap.set(ip, entry);
  if (entry.count > 30) {
    return res.status(429).json({ message: 'Too many requests. Please try again later.' });
  }
  return next();
}

router.use(publicRateLimit);

async function resolvePublicSchool(schoolSlug) {
  const { rows } = await query(
    `SELECT id, name, code, logo_url FROM schools
     WHERE (UPPER(code) = UPPER($1) OR id::text = $1) AND is_active = TRUE
     LIMIT 1`,
    [schoolSlug]
  );
  return rows[0] || null;
}

router.get('/:schoolSlug/campaign', async (req, res) => {
  await ensureDatabaseReady();
  const school = await resolvePublicSchool(req.params.schoolSlug);
  if (!school) return res.status(404).json({ message: 'School admission portal not found' });

  const campRes = await query(
    `SELECT id, name, academic_session_id, start_date, end_date, application_fee, currency,
            instructions, required_documents, form_config
     FROM admission_campaigns
     WHERE school_id = $1 AND status = 'ACTIVE'
       AND CURRENT_DATE BETWEEN start_date AND end_date
     ORDER BY created_at DESC LIMIT 1`,
    [school.id]
  );

  if (campRes.rows.length === 0) {
    return res.status(404).json({ message: 'No active admission campaign is currently open' });
  }
  const campaign = campRes.rows[0];
  const classesRes = await query(
    `SELECT c.id, c.name
     FROM admission_campaign_classes cc
     JOIN classes c ON c.id = cc.class_id
     WHERE cc.campaign_id = $1
     ORDER BY c.display_order ASC, c.name ASC`,
    [campaign.id]
  );

  return res.json({ school, campaign, classes: classesRes.rows });
});

router.post('/:schoolSlug/applications', async (req, res) => {
  await ensureDatabaseReady();
  const school = await resolvePublicSchool(req.params.schoolSlug);
  if (!school) return res.status(404).json({ message: 'School admission portal not found' });

  const data = z
    .object({
      applyingClassId: z.string().uuid(),
      firstName: z.string().trim().min(1),
      lastName: z.string().trim().min(1),
      dob: z.string().min(8),
      gender: z.string().min(1),
      guardianName: z.string().trim().min(2),
      guardianMobile: z.string().trim().min(7).max(20),
      guardianRelationship: z.string().default('Parent'),
      currentAddress: z.string().trim().min(3),
      city: z.string().trim().min(2),
      state: z.string().trim().min(2),
      postalCode: z.string().trim().min(3),
    })
    .parse(req.body);

  const created = await withTransaction(async (client) => {
    const campRes = await client.query(
      `SELECT * FROM admission_campaigns
       WHERE school_id = $1 AND status = 'ACTIVE'
         AND CURRENT_DATE BETWEEN start_date AND end_date
       ORDER BY created_at DESC LIMIT 1`,
      [school.id]
    );
    if (campRes.rows.length === 0) {
      throw Object.assign(new Error('No active admission campaign is open'), { status: 400 });
    }
    const camp = campRes.rows[0];
    const appNo = await generateApplicationNumber(client, school.id, school.code);
    const trackingToken = generateTrackingToken();

    const appIns = await client.query(
      `INSERT INTO admission_applications (
         school_id, campaign_id, academic_session_id, applying_class_id,
         application_number, public_tracking_token, source, status, submitted_at
       ) VALUES ($1,$2,$3,$4,$5,$6,'PUBLIC','SUBMITTED',NOW())
       RETURNING application_number, status, submitted_at, id`,
      [school.id, camp.id, camp.academic_session_id, data.applyingClassId, appNo, trackingToken]
    );
    const appRow = appIns.rows[0];

    await client.query(
      `INSERT INTO admission_applicants (application_id, first_name, last_name, dob, gender)
       VALUES ($1,$2,$3,$4::date,$5)`,
      [appRow.id, data.firstName, data.lastName, data.dob, data.gender]
    );
    await client.query(
      `INSERT INTO admission_guardians (application_id, full_name, relationship, mobile, is_primary)
       VALUES ($1,$2,$3,$4,TRUE)`,
      [appRow.id, data.guardianName, data.guardianRelationship, data.guardianMobile]
    );
    await client.query(
      `INSERT INTO admission_application_addresses (application_id, current_address, same_as_current, city, state, postal_code)
       VALUES ($1,$2,TRUE,$3,$4,$5)`,
      [appRow.id, data.currentAddress, data.city, data.state, data.postalCode]
    );

    return {
      applicationNumber: appRow.application_number,
      trackingToken,
      status: appRow.status,
      submittedAt: appRow.submitted_at,
    };
  });

  return res.status(201).json(created);
});

router.post('/:schoolSlug/track', async (req, res) => {
  await ensureDatabaseReady();
  const school = await resolvePublicSchool(req.params.schoolSlug);
  if (!school) return res.status(404).json({ message: 'Application not found' });

  const { applicationNumber, trackingToken } = z
    .object({
      applicationNumber: z.string().trim().min(4),
      trackingToken: z.string().trim().min(10),
    })
    .parse(req.body);

  const { rows } = await query(
    `SELECT a.application_number, a.status, a.submitted_at, c.name AS class_name
     FROM admission_applications a
     JOIN classes c ON c.id = a.applying_class_id
     WHERE a.school_id = $1 AND a.application_number = $2 AND a.public_tracking_token = $3`,
    [school.id, applicationNumber, trackingToken]
  );

  if (rows.length === 0) {
    return res.status(404).json({ message: 'Invalid application reference or tracking token' });
  }
  return res.json({ tracking: rows[0] });
});

module.exports = router;
