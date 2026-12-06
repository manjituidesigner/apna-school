const express = require('express');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const { authenticate, requirePermission } = require('../middleware/auth');
const {
  checkClassCapacity,
  generateApplicationNumber,
  generateTrackingToken,
  validateDocumentFile,
  validateStatusTransition,
} = require('../utils/admissionHelpers');

const router = express.Router();

function requireSchoolTenant(req, res, next) {
  if (!req.user?.school_id) {
    return res.status(403).json({ message: 'School tenant context is required' });
  }
  return next();
}

router.use(authenticate, requireSchoolTenant);

async function logAdmissionHistory(client, req, applicationId, fromStatus, toStatus, reason = null) {
  await client.query(
    `INSERT INTO admission_status_history
       (school_id, application_id, from_status, to_status, reason, changed_by, changed_by_name)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      req.user.school_id,
      applicationId,
      fromStatus,
      toStatus,
      reason,
      req.user.id,
      req.user.full_name || req.user.phone || 'Staff',
    ]
  );
  await client.query(
    `INSERT INTO activity_logs (school_id, title, description, department, actor_name)
     VALUES ($1, $2, $3, 'Admissions', $4)`,
    [
      req.user.school_id,
      `Admission ${toStatus}`,
      reason || `Application status changed from ${fromStatus || 'NEW'} to ${toStatus}`,
      req.user.full_name || req.user.phone || 'Staff',
    ]
  );
}

// ==================== DASHBOARD & CAPACITY ====================

router.get('/dashboard', requirePermission('admissions.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const [countsRes, recentRes, campaignsRes, byClassRes] = await Promise.all([
    query(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE status IN ('SUBMITTED','UNDER_REVIEW','SHORTLISTED'))::int AS pending_review,
         COUNT(*) FILTER (WHERE status = 'DOCUMENTS_PENDING')::int AS documents_pending,
         COUNT(*) FILTER (WHERE status = 'APPROVED')::int AS approved,
         COUNT(*) FILTER (WHERE status = 'WAITLISTED')::int AS waitlisted,
         COUNT(*) FILTER (WHERE status = 'ENROLLED')::int AS enrolled,
         COUNT(*) FILTER (WHERE status = 'REJECTED')::int AS rejected
       FROM admission_applications
       WHERE school_id = $1`,
      [schoolId]
    ),
    query(
      `SELECT a.id, a.application_number, a.status, a.created_at, a.submitted_at,
              ap.first_name, ap.last_name, c.name AS class_name, s.name AS session_name
       FROM admission_applications a
       JOIN admission_applicants ap ON ap.application_id = a.id
       JOIN classes c ON c.id = a.applying_class_id
       JOIN academic_sessions s ON s.id = a.academic_session_id
       WHERE a.school_id = $1
       ORDER BY a.created_at DESC
       LIMIT 6`,
      [schoolId]
    ),
    query(
      `SELECT id, name, start_date, end_date, status
       FROM admission_campaigns
       WHERE school_id = $1 AND status IN ('ACTIVE','SCHEDULED')
       ORDER BY end_date ASC LIMIT 5`,
      [schoolId]
    ),
    query(
      `SELECT c.name AS class_name, COUNT(a.id)::int AS applications_count
       FROM classes c
       LEFT JOIN admission_applications a ON a.applying_class_id = c.id AND a.school_id = $1
       WHERE c.school_id = $1
       GROUP BY c.id, c.name, c.display_order
       ORDER BY c.display_order ASC, c.name ASC`,
      [schoolId]
    ),
  ]);

  const c = countsRes.rows[0] || {};
  return res.json({
    stats: {
      totalApplications: c.total ?? 0,
      pendingReview: c.pending_review ?? 0,
      documentsPending: c.documents_pending ?? 0,
      approved: c.approved ?? 0,
      waitlisted: c.waitlisted ?? 0,
      enrolled: c.enrolled ?? 0,
      rejected: c.rejected ?? 0,
    },
    recentApplications: recentRes.rows,
    upcomingDeadlines: campaignsRes.rows,
    applicationsByClass: byClassRes.rows,
  });
});

router.get('/dashboard/trends', requirePermission('admissions.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT TO_CHAR(DATE_TRUNC('month', created_at), 'YYYY-MM') AS month,
            COUNT(*)::int AS count
     FROM admission_applications
     WHERE school_id = $1
     GROUP BY 1
     ORDER BY 1 ASC
     LIMIT 12`,
    [req.user.school_id]
  );
  return res.json({ trends: rows });
});

router.get('/dashboard/class-capacity', requirePermission('admissions.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const { rows } = await query(
    `SELECT c.id AS class_id, c.name AS class_name,
            COALESCE(MAX(cc.seat_limit), c.capacity, 40)::int AS total_seats,
            (SELECT COUNT(*)::int FROM student_enrollments se
             WHERE se.school_id = $1 AND se.class_id = c.id AND se.status = 'ENROLLED') AS enrolled_count,
            (SELECT COUNT(*)::int FROM admission_applications aa
             WHERE aa.school_id = $1 AND aa.applying_class_id = c.id AND aa.status = 'APPROVED') AS approved_reserved,
            (SELECT COUNT(*)::int FROM admission_applications aa
             WHERE aa.school_id = $1 AND aa.applying_class_id = c.id AND aa.status = 'WAITLISTED') AS waitlisted_count
     FROM classes c
     LEFT JOIN admission_campaign_classes cc ON cc.class_id = c.id
     WHERE c.school_id = $1
     GROUP BY c.id, c.name, c.capacity, c.display_order
     ORDER BY c.display_order ASC, c.name ASC`,
    [schoolId]
  );

  const capacity = rows.map((r) => ({
    ...r,
    available_seats: Math.max(0, r.total_seats - r.enrolled_count - r.approved_reserved),
  }));
  return res.json({ capacity });
});

router.get('/capacity', requirePermission('admissions.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const { rows } = await query(
    `SELECT c.id AS class_id, c.name AS class_name,
            COALESCE(c.capacity, 40)::int AS total_seats,
            (SELECT COUNT(*)::int FROM student_enrollments se
             WHERE se.school_id = $1 AND se.class_id = c.id AND se.status = 'ENROLLED') AS enrolled_count,
            (SELECT COUNT(*)::int FROM admission_applications aa
             WHERE aa.school_id = $1 AND aa.applying_class_id = c.id AND aa.status = 'APPROVED') AS approved_reserved,
            (SELECT COUNT(*)::int FROM admission_applications aa
             WHERE aa.school_id = $1 AND aa.applying_class_id = c.id AND aa.status = 'WAITLISTED') AS waitlisted_count
     FROM classes c
     WHERE c.school_id = $1
     ORDER BY c.display_order ASC, c.name ASC`,
    [schoolId]
  );
  return res.json({
    capacity: rows.map((r) => ({
      ...r,
      available_seats: Math.max(0, r.total_seats - r.enrolled_count - r.approved_reserved),
    })),
  });
});

// ==================== CAMPAIGNS ====================

const campaignSchema = z.object({
  name: z.string().trim().min(2).max(180),
  academicSessionId: z.string().uuid(),
  startDate: z.string().min(8),
  endDate: z.string().min(8),
  startTime: z.string().default('00:00'),
  endTime: z.string().default('23:59'),
  maxCapacity: z.number().int().positive().optional().nullable(),
  applicationFee: z.number().min(0).default(0),
  currency: z.string().default('INR'),
  instructions: z.string().optional().nullable(),
  status: z.enum(['DRAFT', 'SCHEDULED', 'ACTIVE', 'PAUSED', 'CLOSED', 'ARCHIVED']).default('DRAFT'),
  requiredDocuments: z.array(z.string()).default(['BIRTH_CERTIFICATE', 'STUDENT_PHOTO']),
  classSeats: z
    .array(z.object({ classId: z.string().uuid(), seatLimit: z.number().int().min(1) }))
    .default([]),
});

router.get('/campaigns', requirePermission('admissions.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT c.*, s.name AS session_name,
            (SELECT COUNT(*)::int FROM admission_applications a WHERE a.campaign_id = c.id) AS applications_count,
            COALESCE(
              (SELECT json_agg(json_build_object('classId', cc.class_id, 'seatLimit', cc.seat_limit, 'className', cl.name))
               FROM admission_campaign_classes cc
               JOIN classes cl ON cl.id = cc.class_id
               WHERE cc.campaign_id = c.id),
              '[]'::json
            ) AS classes
     FROM admission_campaigns c
     JOIN academic_sessions s ON s.id = c.academic_session_id
     WHERE c.school_id = $1
     ORDER BY c.created_at DESC`,
    [req.user.school_id]
  );
  return res.json({ campaigns: rows });
});

router.post('/campaigns', requirePermission('admissions.campaign.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const data = campaignSchema.parse(req.body);
  if (new Date(data.endDate) < new Date(data.startDate)) {
    return res.status(400).json({ message: 'End date must be on or after start date' });
  }

  const campaign = await withTransaction(async (client) => {
    const ins = await client.query(
      `INSERT INTO admission_campaigns (
         school_id, academic_session_id, name, start_date, end_date, start_time, end_time,
         max_capacity, application_fee, currency, instructions, status, required_documents, created_by
       ) VALUES ($1,$2,$3,$4::date,$5::date,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14)
       RETURNING *`,
      [
        req.user.school_id,
        data.academicSessionId,
        data.name,
        data.startDate,
        data.endDate,
        data.startTime,
        data.endTime,
        data.maxCapacity ?? null,
        data.applicationFee,
        data.currency,
        data.instructions || null,
        data.status,
        JSON.stringify(data.requiredDocuments),
        req.user.id,
      ]
    );
    const c = ins.rows[0];
    for (const cs of data.classSeats) {
      await client.query(
        `INSERT INTO admission_campaign_classes (campaign_id, class_id, seat_limit)
         VALUES ($1, $2, $3) ON CONFLICT (campaign_id, class_id) DO UPDATE SET seat_limit = EXCLUDED.seat_limit`,
        [c.id, cs.classId, cs.seatLimit]
      );
    }
    return c;
  });

  return res.status(201).json({ campaign });
});

router.patch('/campaigns/:id', requirePermission('admissions.campaign.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const data = campaignSchema.partial().parse(req.body);
  const updated = await withTransaction(async (client) => {
    const existing = await client.query(
      `SELECT * FROM admission_campaigns WHERE id = $1 AND school_id = $2`,
      [req.params.id, req.user.school_id]
    );
    if (existing.rows.length === 0) return null;
    const cur = existing.rows[0];
    const { rows } = await client.query(
      `UPDATE admission_campaigns
       SET name = $1, start_date = $2::date, end_date = $3::date,
           application_fee = $4, instructions = $5,
           required_documents = $6::jsonb, updated_at = NOW()
       WHERE id = $7 AND school_id = $8 RETURNING *`,
      [
        data.name ?? cur.name,
        data.startDate ?? cur.start_date,
        data.endDate ?? cur.end_date,
        data.applicationFee ?? cur.application_fee,
        data.instructions !== undefined ? data.instructions : cur.instructions,
        JSON.stringify(data.requiredDocuments ?? cur.required_documents),
        req.params.id,
        req.user.school_id,
      ]
    );
    if (Array.isArray(data.classSeats)) {
      await client.query(`DELETE FROM admission_campaign_classes WHERE campaign_id = $1`, [req.params.id]);
      for (const cs of data.classSeats) {
        await client.query(
          `INSERT INTO admission_campaign_classes (campaign_id, class_id, seat_limit) VALUES ($1, $2, $3)`,
          [req.params.id, cs.classId, cs.seatLimit]
        );
      }
    }
    return rows[0];
  });
  if (!updated) return res.status(404).json({ message: 'Campaign not found' });
  return res.json({ campaign: updated });
});

router.post('/campaigns/:id/activate', requirePermission('admissions.campaign.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `UPDATE admission_campaigns SET status = 'ACTIVE', updated_at = NOW()
     WHERE id = $1 AND school_id = $2 RETURNING *`,
    [req.params.id, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Campaign not found' });
  return res.json({ campaign: rows[0] });
});

router.post('/campaigns/:id/pause', requirePermission('admissions.campaign.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `UPDATE admission_campaigns SET status = 'PAUSED', updated_at = NOW()
     WHERE id = $1 AND school_id = $2 RETURNING *`,
    [req.params.id, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Campaign not found' });
  return res.json({ campaign: rows[0] });
});

// ==================== APPLICATIONS ====================

const createApplicationSchema = z.object({
  campaignId: z.string().uuid(),
  academicSessionId: z.string().uuid().optional(),
  applyingClassId: z.string().uuid(),
  overridePeriod: z.boolean().default(false),
  submitNow: z.boolean().default(true),
  applicant: z.object({
    firstName: z.string().trim().min(1),
    middleName: z.string().trim().optional().nullable(),
    lastName: z.string().trim().min(1),
    dob: z.string().min(8),
    gender: z.string().min(1),
    bloodGroup: z.string().optional().nullable(),
    nationality: z.string().default('Indian'),
    emergencyContact: z.string().optional().nullable(),
    educationalSupport: z.string().optional().nullable(),
    medicalNotes: z.string().optional().nullable(),
    medicalConsent: z.boolean().default(false),
  }),
  guardians: z
    .array(
      z.object({
        fullName: z.string().trim().min(2),
        relationship: z.string().min(2),
        mobile: z.string().trim().min(7).max(20),
        email: z.string().email().optional().nullable().or(z.literal('')),
        occupation: z.string().optional().nullable(),
        isPrimary: z.boolean().default(false),
        isEmergency: z.boolean().default(false),
      })
    )
    .min(1, 'At least one parent/guardian is required'),
  address: z.object({
    currentAddress: z.string().trim().min(3),
    permanentAddress: z.string().optional().nullable(),
    sameAsCurrent: z.boolean().default(true),
    city: z.string().trim().min(2),
    state: z.string().trim().min(2),
    postalCode: z.string().trim().min(3),
    country: z.string().default('India'),
  }),
  previousSchool: z
    .object({
      schoolName: z.string().optional().nullable(),
      previousClass: z.string().optional().nullable(),
      previousSession: z.string().optional().nullable(),
      schoolAddress: z.string().optional().nullable(),
      tcAvailable: z.boolean().default(false),
      schoolContact: z.string().optional().nullable(),
    })
    .optional(),
});

router.get('/applications', requirePermission('admissions.application.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { q, status, classId, campaignId, sessionId, page = '1', limit = '25' } = req.query;
  const params = [req.user.school_id];
  const where = ['a.school_id = $1'];

  if (q && String(q).trim()) {
    params.push(`%${String(q).trim()}%`);
    where.push(
      `(a.application_number ILIKE $${params.length} OR ap.first_name ILIKE $${params.length} OR ap.last_name ILIKE $${params.length})`
    );
  }
  if (status && status !== 'ALL') {
    params.push(String(status));
    where.push(`a.status = $${params.length}`);
  }
  if (classId) {
    params.push(String(classId));
    where.push(`a.applying_class_id = $${params.length}`);
  }
  if (campaignId) {
    params.push(String(campaignId));
    where.push(`a.campaign_id = $${params.length}`);
  }
  if (sessionId) {
    params.push(String(sessionId));
    where.push(`a.academic_session_id = $${params.length}`);
  }

  const lim = Math.min(100, Math.max(1, Number(limit) || 25));
  const offset = (Math.max(1, Number(page) || 1) - 1) * lim;
  params.push(lim, offset);

  const { rows } = await query(
    `SELECT a.*, ap.first_name, ap.middle_name, ap.last_name, ap.dob, ap.gender,
            c.name AS class_name, s.name AS session_name, camp.name AS campaign_name,
            u.full_name AS reviewer_name,
            g.full_name AS primary_guardian_name, g.mobile AS primary_guardian_mobile
     FROM admission_applications a
     JOIN admission_applicants ap ON ap.application_id = a.id
     JOIN classes c ON c.id = a.applying_class_id
     JOIN academic_sessions s ON s.id = a.academic_session_id
     JOIN admission_campaigns camp ON camp.id = a.campaign_id
     LEFT JOIN users u ON u.id = a.assigned_reviewer_id
     LEFT JOIN LATERAL (
       SELECT full_name, mobile FROM admission_guardians
       WHERE application_id = a.id
       ORDER BY is_primary DESC LIMIT 1
     ) g ON TRUE
     WHERE ${where.join(' AND ')}
     ORDER BY a.created_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  return res.json({ applications: rows });
});

router.post('/applications', requirePermission('admissions.application.create'), async (req, res) => {
  await ensureDatabaseReady();
  const data = createApplicationSchema.parse(req.body);
  const schoolId = req.user.school_id;

  const result = await withTransaction(async (client) => {
    const campRes = await client.query(
      `SELECT c.*, sc.code AS school_code
       FROM admission_campaigns c
       JOIN schools sc ON sc.id = c.school_id
       WHERE c.id = $1 AND c.school_id = $2`,
      [data.campaignId, schoolId]
    );
    if (campRes.rows.length === 0) {
      throw Object.assign(new Error('Admission campaign not found'), { status: 404 });
    }
    const camp = campRes.rows[0];
    const todayStr = new Date().toISOString().slice(0, 10);
    const startStr = new Date(camp.start_date).toISOString().slice(0, 10);
    const endStr = new Date(camp.end_date).toISOString().slice(0, 10);

    if (!data.overridePeriod && (todayStr < startStr || todayStr > endStr)) {
      throw Object.assign(
        new Error('Application date is outside the campaign admission window (enable override for internal entry)'),
        { status: 400 }
      );
    }

    const appNo = await generateApplicationNumber(client, schoolId, camp.school_code);
    const token = generateTrackingToken();
    const initialStatus = data.submitNow ? 'SUBMITTED' : 'DRAFT';
    const sessionId = data.academicSessionId || camp.academic_session_id;
    const feeAmt = Number(camp.application_fee || 0);

    const appIns = await client.query(
      `INSERT INTO admission_applications (
         school_id, campaign_id, academic_session_id, applying_class_id,
         application_number, public_tracking_token, source, override_period,
         status, fee_amount, fee_currency, fee_payment_status, submitted_at, created_by
       ) VALUES ($1,$2,$3,$4,$5,$6,'INTERNAL',$7,$8,$9,$10,$11,$12,$13)
       RETURNING *`,
      [
        schoolId,
        camp.id,
        sessionId,
        data.applyingClassId,
        appNo,
        token,
        data.overridePeriod,
        initialStatus,
        feeAmt,
        camp.currency || 'INR',
        feeAmt > 0 ? 'PENDING' : 'NOT_REQUIRED',
        data.submitNow ? new Date() : null,
        req.user.id,
      ]
    );
    const appRow = appIns.rows[0];

    await client.query(
      `INSERT INTO admission_applicants (
         application_id, first_name, middle_name, last_name, dob, gender,
         blood_group, nationality, emergency_contact, educational_support, medical_notes, medical_consent
       ) VALUES ($1,$2,$3,$4,$5::date,$6,$7,$8,$9,$10,$11,$12)`,
      [
        appRow.id,
        data.applicant.firstName,
        data.applicant.middleName || null,
        data.applicant.lastName,
        data.applicant.dob,
        data.applicant.gender,
        data.applicant.bloodGroup || null,
        data.applicant.nationality || 'Indian',
        data.applicant.emergencyContact || null,
        data.applicant.educationalSupport || null,
        data.applicant.medicalNotes || null,
        data.applicant.medicalConsent,
      ]
    );

    for (const g of data.guardians) {
      await client.query(
        `INSERT INTO admission_guardians (
           application_id, full_name, relationship, mobile, email, occupation, is_primary, is_emergency
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          appRow.id,
          g.fullName,
          g.relationship,
          g.mobile,
          g.email || null,
          g.occupation || null,
          g.isPrimary,
          g.isEmergency,
        ]
      );
    }

    await client.query(
      `INSERT INTO admission_application_addresses (
         application_id, current_address, permanent_address, same_as_current, city, state, postal_code, country
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        appRow.id,
        data.address.currentAddress,
        data.address.sameAsCurrent ? data.address.currentAddress : data.address.permanentAddress || null,
        data.address.sameAsCurrent,
        data.address.city,
        data.address.state,
        data.address.postalCode,
        data.address.country || 'India',
      ]
    );

    if (data.previousSchool) {
      await client.query(
        `INSERT INTO admission_previous_schools (
           application_id, school_name, previous_class, previous_session, school_address, tc_available, school_contact
         ) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [
          appRow.id,
          data.previousSchool.schoolName || null,
          data.previousSchool.previousClass || null,
          data.previousSchool.previousSession || null,
          data.previousSchool.schoolAddress || null,
          Boolean(data.previousSchool.tcAvailable),
          data.previousSchool.schoolContact || null,
        ]
      );
    }

    // Seed required document placeholders from campaign
    const reqDocs = Array.isArray(camp.required_documents) ? camp.required_documents : [];
    for (const docType of reqDocs) {
      await client.query(
        `INSERT INTO admission_documents (school_id, application_id, document_type, status)
         VALUES ($1, $2, $3, 'NOT_UPLOADED')`,
        [schoolId, appRow.id, String(docType)]
      );
    }

    await logAdmissionHistory(client, req, appRow.id, null, initialStatus, 'Application created');
    return appRow;
  });

  return res.status(201).json({ application: result });
});

router.get('/applications/:id', requirePermission('admissions.application.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const appId = req.params.id;

  const appRes = await query(
    `SELECT a.*, c.name AS class_name, s.name AS session_name, camp.name AS campaign_name,
            u.full_name AS reviewer_name
     FROM admission_applications a
     JOIN classes c ON c.id = a.applying_class_id
     JOIN academic_sessions s ON s.id = a.academic_session_id
     JOIN admission_campaigns camp ON camp.id = a.campaign_id
     LEFT JOIN users u ON u.id = a.assigned_reviewer_id
     WHERE a.id = $1 AND a.school_id = $2`,
    [appId, schoolId]
  );
  if (appRes.rows.length === 0) return res.status(404).json({ message: 'Application not found' });

  const [applicantRes, guardiansRes, addressRes, prevRes, docsRes, notesRes, historyRes] =
    await Promise.all([
      query(`SELECT * FROM admission_applicants WHERE application_id = $1`, [appId]),
      query(`SELECT * FROM admission_guardians WHERE application_id = $1 ORDER BY is_primary DESC`, [appId]),
      query(`SELECT * FROM admission_application_addresses WHERE application_id = $1`, [appId]),
      query(`SELECT * FROM admission_previous_schools WHERE application_id = $1`, [appId]),
      query(`SELECT * FROM admission_documents WHERE application_id = $1 ORDER BY document_type ASC`, [appId]),
      query(`SELECT * FROM admission_review_notes WHERE application_id = $1 ORDER BY created_at DESC`, [appId]),
      query(`SELECT * FROM admission_status_history WHERE application_id = $1 ORDER BY created_at DESC`, [appId]),
    ]);

  return res.json({
    application: appRes.rows[0],
    applicant: applicantRes.rows[0] || null,
    guardians: guardiansRes.rows,
    address: addressRes.rows[0] || null,
    previousSchool: prevRes.rows[0] || null,
    documents: docsRes.rows,
    notes: notesRes.rows,
    statusHistory: historyRes.rows,
  });
});

// ==================== WORKFLOW TRANSITIONS ====================

async function transitionApplicationStatus(req, res, targetStatus, { reason = null, requireReason = false } = {}) {
  await ensureDatabaseReady();
  if (requireReason && (!reason || String(reason).trim().length < 3)) {
    return res.status(400).json({ message: 'A decision reason (min 3 characters) is required' });
  }

  const updated = await withTransaction(async (client) => {
    const curRes = await client.query(
      `SELECT * FROM admission_applications WHERE id = $1 AND school_id = $2 FOR UPDATE`,
      [req.params.id, req.user.school_id]
    );
    if (curRes.rows.length === 0) {
      throw Object.assign(new Error('Application not found'), { status: 404 });
    }
    const appRow = curRes.rows[0];
    if (!validateStatusTransition(appRow.status, targetStatus)) {
      throw Object.assign(
        new Error(`Invalid status transition from ${appRow.status} to ${targetStatus}`),
        { status: 400 }
      );
    }

    if (targetStatus === 'APPROVED') {
      const cap = await checkClassCapacity(
        client,
        req.user.school_id,
        appRow.campaign_id,
        appRow.academic_session_id,
        appRow.applying_class_id
      );
      if (!cap.exists || cap.available <= 0) {
        throw Object.assign(
          new Error(`No available seats in ${cap.className || 'selected class'} for approval`),
          { status: 409 }
        );
      }
      const unverifiedRes = await client.query(
        `SELECT COUNT(*)::int AS cnt FROM admission_documents
         WHERE application_id = $1 AND status NOT IN ('VERIFIED')`,
        [appRow.id]
      );
      const overrideDocs = Boolean(req.body?.overrideDocs);
      if ((unverifiedRes.rows[0]?.cnt ?? 0) > 0 && !overrideDocs) {
        throw Object.assign(
          new Error('All required documents must be verified before approval (or pass overrideDocs)'),
          { status: 400 }
        );
      }
    }

    const { rows } = await client.query(
      `UPDATE admission_applications
       SET status = $1,
           submitted_at = COALESCE(submitted_at, CASE WHEN $1 = 'SUBMITTED' THEN NOW() ELSE NULL END),
           decided_at = CASE WHEN $1 IN ('APPROVED','REJECTED','WAITLISTED') THEN NOW() ELSE decided_at END,
           decision_reason = COALESCE($2, decision_reason),
           updated_at = NOW()
       WHERE id = $3 RETURNING *`,
      [targetStatus, reason, appRow.id]
    );
    await logAdmissionHistory(client, req, appRow.id, appRow.status, targetStatus, reason);
    return rows[0];
  });

  return res.json({ application: updated });
}

router.post('/applications/:id/submit', requirePermission('admissions.application.create'), (req, res) =>
  transitionApplicationStatus(req, res, 'SUBMITTED', { reason: 'Application submitted' })
);
router.post('/applications/:id/start-review', requirePermission('admissions.application.review'), (req, res) =>
  transitionApplicationStatus(req, res, 'UNDER_REVIEW', { reason: 'Review started' })
);
router.post('/applications/:id/request-documents', requirePermission('admissions.application.review'), (req, res) =>
  transitionApplicationStatus(req, res, 'DOCUMENTS_PENDING', { reason: req.body?.reason || 'Additional documents requested' })
);
router.post('/applications/:id/shortlist', requirePermission('admissions.application.review'), (req, res) =>
  transitionApplicationStatus(req, res, 'SHORTLISTED', { reason: req.body?.reason || 'Shortlisted' })
);
router.post('/applications/:id/waitlist', requirePermission('admissions.application.review'), (req, res) =>
  transitionApplicationStatus(req, res, 'WAITLISTED', { reason: req.body?.reason || 'Added to waitlist' })
);
router.post('/applications/:id/approve', requirePermission('admissions.application.approve'), (req, res) =>
  transitionApplicationStatus(req, res, 'APPROVED', { reason: req.body?.reason || 'Application approved' })
);
router.post('/applications/:id/reject', requirePermission('admissions.application.reject'), (req, res) =>
  transitionApplicationStatus(req, res, 'REJECTED', { reason: req.body?.reason, requireReason: true })
);
router.post('/applications/:id/withdraw', requirePermission('admissions.update'), (req, res) =>
  transitionApplicationStatus(req, res, 'WITHDRAWN', { reason: req.body?.reason || 'Withdrawn' })
);

router.post('/applications/:id/assign-reviewer', requirePermission('admissions.application.assign'), async (req, res) => {
  await ensureDatabaseReady();
  const { reviewerId } = z.object({ reviewerId: z.string().uuid() }).parse(req.body);
  const { rows } = await query(
    `UPDATE admission_applications SET assigned_reviewer_id = $1, updated_at = NOW()
     WHERE id = $2 AND school_id = $3 RETURNING *`,
    [reviewerId, req.params.id, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Application not found' });
  return res.json({ application: rows[0] });
});

router.post('/applications/:id/notes', requirePermission('admissions.application.review'), async (req, res) => {
  await ensureDatabaseReady();
  const { noteText } = z.object({ noteText: z.string().trim().min(2).max(2000) }).parse(req.body);
  const { rows } = await query(
    `INSERT INTO admission_review_notes (school_id, application_id, note_text, visibility, created_by, created_by_name)
     VALUES ($1, $2, $3, 'INTERNAL_ONLY', $4, $5) RETURNING *`,
    [req.user.school_id, req.params.id, noteText, req.user.id, req.user.full_name || 'Reviewer']
  );
  return res.status(201).json({ note: rows[0] });
});

// ==================== DOCUMENTS ====================

router.post('/applications/:id/documents', requirePermission('admissions.application.create'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      documentType: z.string().trim().min(2).max(60),
      fileName: z.string().trim().min(3).max(255),
      fileUrl: z.string().url(),
      mimeType: z.string().optional(),
      fileSize: z.number().int().positive().optional(),
    })
    .parse(req.body);

  const errMsg = validateDocumentFile(data);
  if (errMsg) return res.status(400).json({ message: errMsg });

  const { rows } = await query(
    `INSERT INTO admission_documents (
       school_id, application_id, document_type, file_name, file_url, mime_type, file_size, status, uploaded_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'UPLOADED', NOW()) RETURNING *`,
    [
      req.user.school_id,
      req.params.id,
      data.documentType,
      data.fileName,
      data.fileUrl,
      data.mimeType || 'application/pdf',
      data.fileSize || 0,
    ]
  );
  return res.status(201).json({ document: rows[0] });
});

router.post('/documents/:documentId/verify', requirePermission('admissions.document.verify'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `UPDATE admission_documents
     SET status = 'VERIFIED', verified_by = $1, verified_at = NOW(), rejection_reason = NULL
     WHERE id = $2 AND school_id = $3 RETURNING *`,
    [req.user.id, req.params.documentId, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Document not found' });
  return res.json({ document: rows[0] });
});

router.post('/documents/:documentId/reject', requirePermission('admissions.document.reject'), async (req, res) => {
  await ensureDatabaseReady();
  const { reason } = z.object({ reason: z.string().trim().min(3) }).parse(req.body);
  const { rows } = await query(
    `UPDATE admission_documents
     SET status = 'REJECTED', verified_by = $1, verified_at = NOW(), rejection_reason = $2
     WHERE id = $3 AND school_id = $4 RETURNING *`,
    [req.user.id, reason, req.params.documentId, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Document not found' });
  return res.json({ document: rows[0] });
});

// ==================== ATOMIC IDEMPOTENT ENROLLMENT ====================

router.post('/applications/:id/enroll', requirePermission('admissions.student.enroll'), async (req, res) => {
  await ensureDatabaseReady();
  const { sectionId, idempotencyKey } = z
    .object({
      sectionId: z.string().uuid().optional().nullable(),
      idempotencyKey: z.string().max(120).optional().nullable(),
    })
    .parse(req.body || {});

  const result = await withTransaction(async (client) => {
    const appRes = await client.query(
      `SELECT a.*, c.name AS class_name, sc.code AS school_code
       FROM admission_applications a
       JOIN classes c ON c.id = a.applying_class_id
       JOIN schools sc ON sc.id = a.school_id
       WHERE a.id = $1 AND a.school_id = $2 FOR UPDATE`,
      [req.params.id, req.user.school_id]
    );
    if (appRes.rows.length === 0) {
      throw Object.assign(new Error('Application not found'), { status: 404 });
    }
    const appRow = appRes.rows[0];

    // Idempotent retry check
    if (appRow.status === 'ENROLLED' && appRow.enrolled_student_id) {
      return { alreadyEnrolled: true, studentId: appRow.enrolled_student_id, application: appRow };
    }
    if (appRow.status !== 'APPROVED') {
      throw Object.assign(new Error('Only APPROVED applications can be enrolled'), { status: 400 });
    }

    // Recheck capacity (excluding this approved application itself since it already holds a reservation)
    const cap = await checkClassCapacity(
      client,
      req.user.school_id,
      appRow.campaign_id,
      appRow.academic_session_id,
      appRow.applying_class_id
    );
    if (cap.enrolled >= cap.totalSeats) {
      throw Object.assign(new Error(`Class ${cap.className} has reached full enrolled capacity`), {
        status: 409,
      });
    }

    const apRes = await client.query(`SELECT * FROM admission_applicants WHERE application_id = $1`, [
      appRow.id,
    ]);
    const ap = apRes.rows[0];
    const fullName = [ap.first_name, ap.middle_name, ap.last_name].filter(Boolean).join(' ');

    // Create official Student record
    const admNo = `ADM-${new Date().getFullYear()}-${appRow.application_number.split('-').pop()}`;
    const stuIns = await client.query(
      `INSERT INTO students (
         school_id, admission_no, full_name, class_name, class_id, section_id,
         dob, gender, blood_group, nationality, photo_url, is_active
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,TRUE)
       RETURNING *`,
      [
        req.user.school_id,
        admNo,
        fullName,
        appRow.class_name,
        appRow.applying_class_id,
        sectionId || null,
        ap.dob,
        ap.gender,
        ap.blood_group,
        ap.nationality,
        ap.photo_url,
      ]
    );
    const student = stuIns.rows[0];

    // Create session-specific enrollment
    await client.query(
      `INSERT INTO student_enrollments (school_id, student_id, academic_session_id, class_id, section_id, status)
       VALUES ($1,$2,$3,$4,$5,'ENROLLED')`,
      [req.user.school_id, student.id, appRow.academic_session_id, appRow.applying_class_id, sectionId || null]
    );

    // Link guardians without duplicating mobile numbers
    const guards = await client.query(`SELECT * FROM admission_guardians WHERE application_id = $1`, [
      appRow.id,
    ]);
    for (const g of guards.rows) {
      const gIns = await client.query(
        `INSERT INTO guardians (school_id, full_name, mobile, email, occupation)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (school_id, mobile) DO UPDATE SET full_name = EXCLUDED.full_name
         RETURNING id`,
        [req.user.school_id, g.full_name, g.mobile, g.email, g.occupation]
      );
      await client.query(
        `INSERT INTO student_guardians (school_id, student_id, guardian_id, relationship, is_primary, is_emergency)
         VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (student_id, guardian_id) DO NOTHING`,
        [req.user.school_id, student.id, gIns.rows[0].id, g.relationship, g.is_primary, g.is_emergency]
      );
    }

    const updApp = await client.query(
      `UPDATE admission_applications
       SET status = 'ENROLLED', enrolled_student_id = $1,
           enrollment_idempotency_key = $2, updated_at = NOW()
       WHERE id = $3 RETURNING *`,
      [student.id, idempotencyKey || null, appRow.id]
    );

    await logAdmissionHistory(
      client,
      req,
      appRow.id,
      'APPROVED',
      'ENROLLED',
      `Enrolled as Student ${admNo}`
    );

    return { alreadyEnrolled: false, student, application: updApp.rows[0] };
  });

  return res.json(result);
});

router.post('/applications/:id/invite-guardian', requirePermission('admissions.student.enroll'), async (req, res) => {
  await ensureDatabaseReady();
  const appRes = await query(
    `SELECT enrolled_student_id FROM admission_applications WHERE id = $1 AND school_id = $2`,
    [req.params.id, req.user.school_id]
  );
  if (appRes.rows.length === 0 || !appRes.rows[0].enrolled_student_id) {
    return res.status(400).json({ message: 'Application must be enrolled before inviting guardians' });
  }
  const { rows } = await query(
    `UPDATE guardians g
     SET invitation_status = 'INVITED', invited_at = NOW(), updated_at = NOW()
     FROM student_guardians sg
     WHERE sg.guardian_id = g.id AND sg.student_id = $1 AND g.school_id = $2
     RETURNING g.id, g.full_name, g.mobile, g.invitation_status`,
    [appRes.rows[0].enrolled_student_id, req.user.school_id]
  );
  return res.json({ invitedGuardians: rows });
});

module.exports = router;
