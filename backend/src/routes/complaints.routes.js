const express = require('express');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const { authenticate, requirePermission } = require('../middleware/auth');
const {
  calculateSlaDueDates,
  canViewComplaint,
  generateAnonymousToken,
  generateComplaintNumber,
  hasConflictOfInterest,
  hashAnonymousToken,
  isValidTransition,
  requiresReason,
} = require('../utils/complaintsEngine');

const router = express.Router();

function requireSchoolTenant(req, res, next) {
  if (!req.user?.school_id) {
    return res.status(403).json({ message: 'School tenant context is required' });
  }
  return next();
}

router.use(authenticate, requireSchoolTenant);

function isUserSchoolAdmin(user) {
  return String(user?.role_slug || '').toLowerCase() === 'school-super-admin';
}

function getUserPerms(user) {
  return Array.isArray(user?.permissions) ? user.permissions : [];
}

const DEFAULT_SLA = {
  CRITICAL: { ack: 1, resolve: 24 },
  HIGH: { ack: 4, resolve: 72 },
  NORMAL: { ack: 24, resolve: 168 },
  LOW: { ack: 48, resolve: 360 },
};

// ==================== DASHBOARD ====================

router.get('/dashboard', requirePermission('complaint.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const canSensitive = isUserSchoolAdmin(req.user) || getUserPerms(req.user).includes('complaint.sensitive.view');
  const confFilter = canSensitive ? '' : `AND is_confidential = FALSE`;

  const [kpiRes, catRes, priRes, overdueRes, recentRes] = await Promise.all([
    query(
      `SELECT
         COUNT(*)::int AS total_complaints,
         COUNT(*) FILTER (WHERE status = 'SUBMITTED')::int AS newly_submitted,
         COUNT(*) FILTER (WHERE status = 'ACKNOWLEDGED')::int AS acknowledged,
         COUNT(*) FILTER (WHERE status = 'ASSIGNED')::int AS assigned,
         COUNT(*) FILTER (WHERE status = 'IN_PROGRESS')::int AS in_progress,
         COUNT(*) FILTER (WHERE status = 'AWAITING_REPORTER')::int AS awaiting_reporter,
         COUNT(*) FILTER (WHERE status = 'UNDER_REVIEW')::int AS under_review,
         COUNT(*) FILTER (WHERE status = 'ESCALATED')::int AS escalated,
         COUNT(*) FILTER (WHERE status NOT IN ('RESOLVED','CLOSED','REJECTED') AND sla_resolve_due_at < NOW())::int AS overdue,
         COUNT(*) FILTER (WHERE status = 'RESOLVED')::int AS resolved,
         COUNT(*) FILTER (WHERE status = 'CLOSED')::int AS closed,
         COUNT(*) FILTER (WHERE status = 'REOPENED')::int AS reopened,
         ROUND(AVG(EXTRACT(EPOCH FROM (resolved_at - created_at)) / 3600) FILTER (WHERE resolved_at IS NOT NULL), 1) AS avg_resolution_hours,
         COUNT(*) FILTER (WHERE resolved_at IS NOT NULL AND resolved_at <= sla_resolve_due_at)::int AS sla_met_count,
         COUNT(*) FILTER (WHERE resolved_at IS NOT NULL)::int AS total_resolved_count
       FROM complaint_cases
       WHERE school_id = $1 ${confFilter}`,
      [schoolId]
    ),
    query(
      `SELECT COALESCE(c.name, 'Uncategorized') AS category, COUNT(cc.id)::int AS count
       FROM complaint_cases cc
       LEFT JOIN complaint_categories c ON c.id = cc.category_id
       WHERE cc.school_id = $1 ${confFilter}
       GROUP BY COALESCE(c.name, 'Uncategorized') ORDER BY count DESC LIMIT 8`,
      [schoolId]
    ),
    query(
      `SELECT priority, COUNT(*)::int AS count
       FROM complaint_cases WHERE school_id = $1 ${confFilter}
       GROUP BY priority`,
      [schoolId]
    ),
    query(
      `SELECT id, reference_number, title, priority, status, sla_resolve_due_at
       FROM complaint_cases
       WHERE school_id = $1 ${confFilter} AND status NOT IN ('RESOLVED','CLOSED','REJECTED') AND sla_resolve_due_at < NOW()
       ORDER BY sla_resolve_due_at ASC LIMIT 10`,
      [schoolId]
    ),
    query(
      `SELECT id, reference_number, title, priority, status, is_confidential, is_anonymous, created_at
       FROM complaint_cases
       WHERE school_id = $1 ${confFilter}
       ORDER BY created_at DESC LIMIT 10`,
      [schoolId]
    ),
  ]);

  const k = kpiRes.rows[0] || {};
  const slaCompliancePct =
    k.total_resolved_count > 0 ? Math.round((k.sla_met_count / k.total_resolved_count) * 100) : 100;

  res.json({
    stats: {
      totalComplaints: k.total_complaints || 0,
      newlySubmitted: k.newly_submitted || 0,
      acknowledged: k.acknowledged || 0,
      assigned: k.assigned || 0,
      inProgress: k.in_progress || 0,
      awaitingReporter: k.awaiting_reporter || 0,
      underReview: k.under_review || 0,
      escalated: k.escalated || 0,
      overdue: k.overdue || 0,
      resolved: k.resolved || 0,
      closed: k.closed || 0,
      reopened: k.reopened || 0,
      avgResolutionHours: Number(k.avg_resolution_hours || 0),
      slaCompliancePct,
    },
    categoryDistribution: catRes.rows,
    priorityDistribution: priRes.rows,
    overdueList: overdueRes.rows,
    recentComplaints: recentRes.rows,
  });
});

// ==================== CATEGORIES & SLA ====================

router.get('/categories', requirePermission('complaint.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(`SELECT * FROM complaint_categories WHERE school_id = $1 ORDER BY name ASC`, [req.user.school_id]);
  res.json({ categories: r.rows });
});

router.post('/categories', requirePermission('complaint.category.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    name: z.string().min(2).max(120),
    description: z.string().optional(),
    defaultPriority: z.enum(['LOW', 'NORMAL', 'HIGH', 'CRITICAL']).default('NORMAL'),
    slaAckHours: z.coerce.number().int().positive().default(24),
    slaResolveHours: z.coerce.number().int().positive().default(168),
    requiresConfidential: z.boolean().default(false),
  });
  const d = schema.parse(req.body);
  const r = await query(
    `INSERT INTO complaint_categories (school_id, name, description, default_priority, sla_ack_hours, sla_resolve_hours, requires_confidential)
     VALUES ($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT (school_id, name) DO UPDATE SET description = EXCLUDED.description, default_priority = EXCLUDED.default_priority, is_active = TRUE
     RETURNING *`,
    [req.user.school_id, d.name.trim(), d.description || null, d.defaultPriority, d.slaAckHours, d.slaResolveHours, d.requiresConfidential]
  );
  res.status(201).json({ category: r.rows[0] });
});

router.get('/sla', requirePermission('complaint.sla.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(`SELECT * FROM complaint_sla_configs WHERE school_id = $1`, [req.user.school_id]);
  res.json({ configs: r.rows });
});

router.post('/sla', requirePermission('complaint.sla.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'CRITICAL']),
    acknowledgeHours: z.coerce.number().int().positive(),
    resolveHours: z.coerce.number().int().positive(),
  });
  const d = schema.parse(req.body);
  const r = await query(
    `INSERT INTO complaint_sla_configs (school_id, priority, acknowledge_hours, resolve_hours, updated_at)
     VALUES ($1,$2,$3,$4,NOW())
     ON CONFLICT (school_id, priority) DO UPDATE SET
       acknowledge_hours = EXCLUDED.acknowledge_hours,
       resolve_hours = EXCLUDED.resolve_hours,
       updated_at = NOW()
     RETURNING *`,
    [req.user.school_id, d.priority, d.acknowledgeHours, d.resolveHours]
  );
  res.json({ config: r.rows[0] });
});

// ==================== COMPLAINTS CRUD ====================

router.get('/', requirePermission('complaint.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const canSensitive = isUserSchoolAdmin(req.user) || getUserPerms(req.user).includes('complaint.sensitive.view');
  const status = String(req.query.status || '').trim();
  const search = String(req.query.search || '').trim().toLowerCase();

  const params = [schoolId];
  let where = `cc.school_id = $1`;
  if (!canSensitive) {
    params.push(req.user.id);
    where += ` AND (cc.is_confidential = FALSE OR cc.reporter_user_id = $${params.length})`;
  }
  if (status) {
    params.push(status);
    where += ` AND cc.status = $${params.length}`;
  }
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (LOWER(cc.title) LIKE $${params.length} OR LOWER(cc.reference_number) LIKE $${params.length})`;
  }

  const r = await query(
    `SELECT cc.id, cc.reference_number, cc.title, cc.complaint_type, cc.priority, cc.status,
            cc.is_confidential, cc.is_anonymous, cc.sla_ack_due_at, cc.sla_resolve_due_at, cc.created_at,
            CASE WHEN cc.is_anonymous THEN 'Anonymous' ELSE cc.reporter_name END AS reporter_display,
            c.name AS category_name,
            d.name AS department_name
     FROM complaint_cases cc
     LEFT JOIN complaint_categories c ON c.id = cc.category_id
     LEFT JOIN departments d ON d.id = cc.department_id
     WHERE ${where}
     ORDER BY cc.created_at DESC
     LIMIT 200`,
    params
  );
  res.json({ complaints: r.rows });
});

router.post('/', requirePermission('complaint.create'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    title: z.string().min(3).max(255),
    categoryId: z.string().uuid().optional().or(z.literal('')),
    complaintType: z.enum(['GENERAL', 'SERVICE_REQUEST', 'INCIDENT', 'SAFETY', 'SUGGESTION', 'GRIEVANCE', 'FEEDBACK']).default('GENERAL'),
    description: z.string().min(5),
    priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'CRITICAL']).default('NORMAL'),
    incidentDate: z.string().optional(),
    incidentLocation: z.string().optional(),
    studentId: z.string().uuid().optional().or(z.literal('')),
    departmentId: z.string().uuid().optional().or(z.literal('')),
    accusedUserId: z.string().uuid().optional().or(z.literal('')),
    isConfidential: z.boolean().default(false),
    isAnonymous: z.boolean().default(false),
  });
  const d = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const result = await withTransaction(async (client) => {
    const slaRes = await client.query(`SELECT * FROM complaint_sla_configs WHERE school_id = $1 AND priority = $2`, [
      schoolId,
      d.priority,
    ]);
    const ackH = slaRes.rows[0]?.acknowledge_hours ?? DEFAULT_SLA[d.priority].ack;
    const resH = slaRes.rows[0]?.resolve_hours ?? DEFAULT_SLA[d.priority].resolve;
    const { slaAckDueAt, slaResolveDueAt } = calculateSlaDueDates({ ackHours: ackH, resolveHours: resH });

    const refNo = await generateComplaintNumber(client, schoolId);
    const ins = await client.query(
      `INSERT INTO complaint_cases (
         school_id, reference_number, title, category_id, complaint_type, description, priority, status,
         incident_date, incident_location, student_id, department_id, reporter_user_id, reporter_name,
         accused_user_id, is_confidential, is_anonymous, sla_ack_due_at, sla_resolve_due_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,'SUBMITTED',$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
       RETURNING *`,
      [
        schoolId,
        refNo,
        d.title.trim(),
        d.categoryId || null,
        d.complaintType,
        d.description.trim(),
        d.priority,
        d.incidentDate || null,
        d.incidentLocation || null,
        d.studentId || null,
        d.departmentId || null,
        d.isAnonymous ? null : req.user.id,
        d.isAnonymous ? 'Anonymous' : req.user.full_name || 'School Member',
        d.accusedUserId || null,
        d.isConfidential,
        d.isAnonymous,
        slaAckDueAt,
        slaResolveDueAt,
      ]
    );
    const complaint = ins.rows[0];

    await client.query(
      `INSERT INTO complaint_status_history (school_id, complaint_id, previous_status, new_status, reason, actor_user_id)
       VALUES ($1,$2,NULL,'SUBMITTED','Complaint submitted',$3)`,
      [schoolId, complaint.id, d.isAnonymous ? null : req.user.id]
    );

    let anonymousTrackingToken = null;
    if (d.isAnonymous) {
      anonymousTrackingToken = generateAnonymousToken();
      await client.query(
        `INSERT INTO complaint_anonymous_tokens (school_id, complaint_id, token_hash) VALUES ($1,$2,$3)`,
        [schoolId, complaint.id, hashAnonymousToken(anonymousTrackingToken)]
      );
    }

    return { complaint, anonymousTrackingToken };
  });

  res.status(201).json(result);
});

router.get('/:id', requirePermission('complaint.view'), async (req, res) => {
  await ensureDatabaseReady();
  const cRes = await query(
    `SELECT cc.*, c.name AS category_name, d.name AS department_name
     FROM complaint_cases cc
     LEFT JOIN complaint_categories c ON c.id = cc.category_id
     LEFT JOIN departments d ON d.id = cc.department_id
     WHERE cc.id = $1 AND cc.school_id = $2`,
    [req.params.id, req.user.school_id]
  );
  if (cRes.rows.length === 0) return res.status(404).json({ message: 'Complaint not found' });
  const complaint = cRes.rows[0];

  if (
    !canViewComplaint({
      userId: req.user.id,
      permissions: getUserPerms(req.user),
      isSchoolAdmin: isUserSchoolAdmin(req.user),
      complaint,
    })
  ) {
    return res.status(403).json({ message: 'Restricted: you are not authorized to view this case' });
  }

  const [histRes, msgRes, resRes] = await Promise.all([
    query(`SELECT * FROM complaint_status_history WHERE complaint_id = $1 ORDER BY created_at ASC`, [complaint.id]),
    query(`SELECT * FROM complaint_messages WHERE complaint_id = $1 ORDER BY created_at ASC`, [complaint.id]),
    query(`SELECT * FROM complaint_resolutions WHERE complaint_id = $1 ORDER BY created_at DESC`, [complaint.id]),
  ]);

  res.json({
    complaint: complaint.is_anonymous ? { ...complaint, reporter_user_id: null, reporter_name: 'Anonymous' } : complaint,
    timeline: histRes.rows,
    messages: msgRes.rows,
    resolutions: resRes.rows,
  });
});

// ==================== WORKFLOW TRANSITIONS ====================

async function transitionComplaint({ schoolId, complaintId, actorUserId, nextStatus, reason = null, extraUpdateSql = '', extraParams = [] }) {
  return withTransaction(async (client) => {
    const curRes = await client.query(`SELECT * FROM complaint_cases WHERE id = $1 AND school_id = $2 FOR UPDATE`, [
      complaintId,
      schoolId,
    ]);
    if (curRes.rows.length === 0) throw Object.assign(new Error('Complaint not found'), { status: 404 });
    const c = curRes.rows[0];

    if (hasConflictOfInterest({ actorUserId, accusedUserId: c.accused_user_id })) {
      throw Object.assign(new Error('Conflict of interest: accused person cannot act on this complaint'), { status: 403 });
    }
    if (!isValidTransition(c.status, nextStatus)) {
      throw Object.assign(new Error(`Invalid transition from ${c.status} to ${nextStatus}`), { status: 400 });
    }
    if (requiresReason(nextStatus) && (!reason || String(reason).trim().length < 3)) {
      throw Object.assign(new Error(`Reason is mandatory when transitioning to ${nextStatus}`), { status: 400 });
    }

    const upRes = await client.query(
      `UPDATE complaint_cases SET status = $1, updated_at = NOW() ${extraUpdateSql}
       WHERE id = $2 RETURNING *`,
      [nextStatus, c.id, ...extraParams]
    );
    await client.query(
      `INSERT INTO complaint_status_history (school_id, complaint_id, previous_status, new_status, reason, actor_user_id)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [schoolId, c.id, c.status, nextStatus, reason || null, actorUserId]
    );
    return upRes.rows[0];
  });
}

router.post('/:id/acknowledge', requirePermission('complaint.acknowledge'), async (req, res) => {
  await ensureDatabaseReady();
  const updated = await transitionComplaint({
    schoolId: req.user.school_id,
    complaintId: req.params.id,
    actorUserId: req.user.id,
    nextStatus: 'ACKNOWLEDGED',
    reason: req.body.reason || 'Complaint acknowledged',
    extraUpdateSql: `, acknowledged_at = COALESCE(acknowledged_at, NOW())`,
  });
  res.json({ complaint: updated });
});

router.post('/:id/assign', requirePermission('complaint.assign'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    departmentId: z.string().uuid().optional(),
    assignedToUserId: z.string().uuid().optional(),
    reason: z.string().optional(),
  });
  const d = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const updated = await withTransaction(async (client) => {
    const curRes = await client.query(`SELECT * FROM complaint_cases WHERE id = $1 AND school_id = $2 FOR UPDATE`, [
      req.params.id,
      schoolId,
    ]);
    if (curRes.rows.length === 0) throw Object.assign(new Error('Complaint not found'), { status: 404 });
    const c = curRes.rows[0];

    if (d.assignedToUserId && hasConflictOfInterest({ actorUserId: d.assignedToUserId, accusedUserId: c.accused_user_id })) {
      throw Object.assign(new Error('Cannot assign complaint to the accused person'), { status: 400 });
    }

    const nextStatus = ['SUBMITTED', 'ACKNOWLEDGED', 'REOPENED', 'ESCALATED'].includes(c.status) ? 'ASSIGNED' : c.status;
    const up = await client.query(
      `UPDATE complaint_cases
       SET department_id = COALESCE($1, department_id),
           assigned_to_user_id = COALESCE($2, assigned_to_user_id),
           status = $3,
           updated_at = NOW()
       WHERE id = $4 RETURNING *`,
      [d.departmentId || null, d.assignedToUserId || null, nextStatus, c.id]
    );
    await client.query(
      `INSERT INTO complaint_assignments (school_id, complaint_id, department_id, assigned_to_user_id, assigned_by_user_id, reason)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [schoolId, c.id, d.departmentId || null, d.assignedToUserId || null, req.user.id, d.reason || null]
    );
    if (nextStatus !== c.status) {
      await client.query(
        `INSERT INTO complaint_status_history (school_id, complaint_id, previous_status, new_status, reason, actor_user_id)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [schoolId, c.id, c.status, nextStatus, d.reason || 'Assigned', req.user.id]
      );
    }
    return up.rows[0];
  });
  res.json({ complaint: updated });
});

router.post('/:id/status', requirePermission('complaint.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const { status, reason } = req.body;
  const updated = await transitionComplaint({
    schoolId: req.user.school_id,
    complaintId: req.params.id,
    actorUserId: req.user.id,
    nextStatus: String(status || '').toUpperCase(),
    reason,
  });
  res.json({ complaint: updated });
});

router.post('/:id/escalate', requirePermission('complaint.escalate'), async (req, res) => {
  await ensureDatabaseReady();
  const updated = await transitionComplaint({
    schoolId: req.user.school_id,
    complaintId: req.params.id,
    actorUserId: req.user.id,
    nextStatus: 'ESCALATED',
    reason: req.body.reason,
  });
  res.json({ complaint: updated });
});

router.post('/:id/resolve', requirePermission('complaint.resolve'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({ resolutionSummary: z.string().min(3), actionTaken: z.string().optional(), outcome: z.string().optional() });
  const d = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const updated = await withTransaction(async (client) => {
    const curRes = await client.query(`SELECT * FROM complaint_cases WHERE id = $1 AND school_id = $2 FOR UPDATE`, [
      req.params.id,
      schoolId,
    ]);
    if (curRes.rows.length === 0) throw Object.assign(new Error('Complaint not found'), { status: 404 });
    const c = curRes.rows[0];

    if (hasConflictOfInterest({ actorUserId: req.user.id, accusedUserId: c.accused_user_id })) {
      throw Object.assign(new Error('Conflict of interest: accused person cannot resolve this complaint'), { status: 403 });
    }
    if (!isValidTransition(c.status, 'RESOLVED')) {
      throw Object.assign(new Error(`Cannot resolve complaint from status ${c.status}`), { status: 400 });
    }

    await client.query(
      `INSERT INTO complaint_resolutions (school_id, complaint_id, resolution_summary, action_taken, outcome, resolved_by_user_id)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [schoolId, c.id, d.resolutionSummary.trim(), d.actionTaken || null, d.outcome || 'RESOLVED', req.user.id]
    );
    const up = await client.query(
      `UPDATE complaint_cases SET status = 'RESOLVED', resolved_at = NOW(), updated_at = NOW() WHERE id = $1 RETURNING *`,
      [c.id]
    );
    await client.query(
      `INSERT INTO complaint_status_history (school_id, complaint_id, previous_status, new_status, reason, actor_user_id)
       VALUES ($1,$2,$3,'RESOLVED',$4,$5)`,
      [schoolId, c.id, c.status, d.resolutionSummary.trim(), req.user.id]
    );
    return up.rows[0];
  });
  res.json({ complaint: updated });
});

router.post('/:id/close', requirePermission('complaint.close'), async (req, res) => {
  await ensureDatabaseReady();
  const updated = await transitionComplaint({
    schoolId: req.user.school_id,
    complaintId: req.params.id,
    actorUserId: req.user.id,
    nextStatus: 'CLOSED',
    reason: req.body.reason || 'Complaint closed',
    extraUpdateSql: `, closed_at = NOW()`,
  });
  res.json({ complaint: updated });
});

router.post('/:id/reopen', requirePermission('complaint.reopen'), async (req, res) => {
  await ensureDatabaseReady();
  const updated = await transitionComplaint({
    schoolId: req.user.school_id,
    complaintId: req.params.id,
    actorUserId: req.user.id,
    nextStatus: 'REOPENED',
    reason: req.body.reason,
  });
  res.json({ complaint: updated });
});

// ==================== MESSAGES vs INTERNAL NOTES (STRICTLY SEPARATED) ====================

router.post('/:id/messages', requirePermission('complaint.message'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({ body: z.string().min(1) });
  const d = schema.parse(req.body);
  const r = await query(
    `INSERT INTO complaint_messages (school_id, complaint_id, sender_type, sender_user_id, body)
     VALUES ($1,$2,'STAFF',$3,$4) RETURNING *`,
    [req.user.school_id, req.params.id, req.user.id, d.body.trim()]
  );
  res.status(201).json({ message: r.rows[0] });
});

router.get('/:id/internal-notes', requirePermission('complaint.internal-note'), async (req, res) => {
  await ensureDatabaseReady();
  const cRes = await query(`SELECT reporter_user_id, accused_user_id FROM complaint_cases WHERE id = $1 AND school_id = $2`, [
    req.params.id,
    req.user.school_id,
  ]);
  if (cRes.rows.length === 0) return res.status(404).json({ message: 'Complaint not found' });
  const c = cRes.rows[0];
  if (hasConflictOfInterest({ actorUserId: req.user.id, accusedUserId: c.accused_user_id })) {
    return res.status(403).json({ message: 'Conflict of interest: cannot access internal notes' });
  }
  const r = await query(`SELECT * FROM complaint_internal_notes WHERE complaint_id = $1 AND school_id = $2 ORDER BY created_at ASC`, [
    req.params.id,
    req.user.school_id,
  ]);
  res.json({ notes: r.rows });
});

router.post('/:id/internal-notes', requirePermission('complaint.internal-note'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({ note: z.string().min(1) });
  const d = schema.parse(req.body);
  const r = await query(
    `INSERT INTO complaint_internal_notes (school_id, complaint_id, author_user_id, note)
     VALUES ($1,$2,$3,$4) RETURNING *`,
    [req.user.school_id, req.params.id, req.user.id, d.note.trim()]
  );
  res.status(201).json({ note: r.rows[0] });
});

router.post('/:id/feedback', requirePermission('complaint.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({ rating: z.coerce.number().int().min(1).max(5), isResolvedConfirmed: z.boolean().default(true), comments: z.string().optional() });
  const d = schema.parse(req.body);
  const r = await query(
    `INSERT INTO complaint_feedback (school_id, complaint_id, rating, is_resolved_confirmed, comments)
     VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (complaint_id) DO UPDATE SET rating = EXCLUDED.rating, comments = EXCLUDED.comments
     RETURNING *`,
    [req.user.school_id, req.params.id, d.rating, d.isResolvedConfirmed, d.comments || null]
  );
  res.status(201).json({ feedback: r.rows[0] });
});

module.exports = router;
