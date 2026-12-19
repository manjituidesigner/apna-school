const express = require('express');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const {
  calculateSlaDueDates,
  generateAnonymousToken,
  generateComplaintNumber,
  hashAnonymousToken,
} = require('../utils/complaintsEngine');

const router = express.Router();

router.post('/schools/:schoolSlug/submit', async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    title: z.string().min(3).max(255),
    description: z.string().min(5),
    priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'CRITICAL']).default('NORMAL'),
  });
  const d = schema.parse(req.body);

  const schRes = await query(`SELECT id FROM schools WHERE code = $1 OR slug = $1 LIMIT 1`, [req.params.schoolSlug]);
  if (schRes.rows.length === 0) return res.status(404).json({ message: 'School not found' });
  const schoolId = schRes.rows[0].id;

  const result = await withTransaction(async (client) => {
    const refNo = await generateComplaintNumber(client, schoolId);
    const { slaAckDueAt, slaResolveDueAt } = calculateSlaDueDates({ ackHours: 24, resolveHours: 168 });
    const ins = await client.query(
      `INSERT INTO complaint_cases (
         school_id, reference_number, title, description, priority, status,
         reporter_name, is_anonymous, sla_ack_due_at, sla_resolve_due_at
       ) VALUES ($1,$2,$3,$4,$5,'SUBMITTED','Anonymous',TRUE,$6,$7) RETURNING id, reference_number, status, created_at`,
      [schoolId, refNo, d.title.trim(), d.description.trim(), d.priority, slaAckDueAt, slaResolveDueAt]
    );
    const rawToken = generateAnonymousToken();
    await client.query(
      `INSERT INTO complaint_anonymous_tokens (school_id, complaint_id, token_hash) VALUES ($1,$2,$3)`,
      [schoolId, ins.rows[0].id, hashAnonymousToken(rawToken)]
    );
    return { complaint: ins.rows[0], trackingToken: rawToken };
  });

  res.status(201).json(result);
});

router.post('/anonymous/verify', async (req, res) => {
  await ensureDatabaseReady();
  const token = String(req.body.trackingToken || '').trim();
  if (!token) return res.status(400).json({ message: 'Tracking token is required' });

  const tokRes = await query(
    `SELECT t.complaint_id, c.reference_number, c.title, c.status, c.priority, c.created_at, c.updated_at
     FROM complaint_anonymous_tokens t
     JOIN complaint_cases c ON c.id = t.complaint_id
     WHERE t.token_hash = $1 AND t.is_revoked = FALSE
     LIMIT 1`,
    [hashAnonymousToken(token)]
  );
  if (tokRes.rows.length === 0) return res.status(404).json({ message: 'Invalid or revoked tracking token' });

  const c = tokRes.rows[0];
  const msgRes = await query(
    `SELECT sender_type, body, created_at FROM complaint_messages WHERE complaint_id = $1 ORDER BY created_at ASC`,
    [c.complaint_id]
  );

  res.json({
    complaint: {
      referenceNumber: c.reference_number,
      title: c.title,
      status: c.status,
      priority: c.priority,
      createdAt: c.created_at,
      updatedAt: c.updated_at,
    },
    messages: msgRes.rows,
  });
});

module.exports = router;
