const crypto = require('crypto');
const express = require('express');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const { authenticate, requirePermission } = require('../middleware/auth');

const router = express.Router();

function requireSchoolTenant(req, res, next) {
  if (!req.user?.school_id) {
    return res.status(403).json({ message: 'School tenant context is required' });
  }
  return next();
}

router.use(authenticate, requireSchoolTenant);

function hashInvitationToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

// ==================== DASHBOARD ====================

router.get('/dashboard', requirePermission('guardians.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const [statsRes, multiRes, recentRes] = await Promise.all([
    query(
      `SELECT
         COUNT(*)::int AS total_guardians,
         COUNT(*) FILTER (WHERE account_status = 'ACTIVE')::int AS active_accounts,
         COUNT(*) FILTER (WHERE invitation_status IN ('INVITED','PENDING','SENT'))::int AS pending_invitations,
         COUNT(*) FILTER (WHERE account_status = 'NOT_ACTIVATED')::int AS unregistered_guardians,
         COUNT(*) FILTER (WHERE account_status = 'SUSPENDED')::int AS suspended_accounts
       FROM guardians
       WHERE school_id = $1 AND status = 'ACTIVE'`,
      [schoolId]
    ),
    query(
      `SELECT COUNT(*)::int AS cnt FROM (
         SELECT guardian_id FROM student_guardians
         WHERE school_id = $1 AND status = 'ACTIVE'
         GROUP BY guardian_id HAVING COUNT(student_id) > 1
       ) sub`,
      [schoolId]
    ),
    query(
      `SELECT g.id, g.full_name, g.mobile, g.email, g.account_status, g.invitation_status, g.created_at,
              (SELECT COUNT(*)::int FROM student_guardians sg
               WHERE sg.guardian_id = g.id AND sg.status = 'ACTIVE') AS linked_students_count
       FROM guardians g
       WHERE g.school_id = $1 AND g.status = 'ACTIVE'
       ORDER BY g.created_at DESC
       LIMIT 6`,
      [schoolId]
    ),
  ]);

  const s = statsRes.rows[0] || {};
  return res.json({
    stats: {
      totalGuardians: s.total_guardians ?? 0,
      activeAccounts: s.active_accounts ?? 0,
      pendingInvitations: s.pending_invitations ?? 0,
      unregisteredGuardians: s.unregistered_guardians ?? 0,
      multipleStudentGuardians: multiRes.rows[0]?.cnt ?? 0,
      suspendedAccounts: s.suspended_accounts ?? 0,
    },
    recentGuardians: recentRes.rows,
  });
});

// ==================== EXPORT ====================

router.get('/export', requirePermission('guardians.export'), async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT g.full_name, g.mobile, g.email, g.occupation, g.account_status, g.invitation_status,
            (SELECT COUNT(*)::int FROM student_guardians sg
             WHERE sg.guardian_id = g.id AND sg.status = 'ACTIVE') AS linked_students_count
     FROM guardians g
     WHERE g.school_id = $1 AND g.status = 'ACTIVE'
     ORDER BY g.full_name ASC`,
    [req.user.school_id]
  );

  await query(
    `INSERT INTO activity_logs (school_id, title, description, department, actor_name)
     VALUES ($1, 'Exported Guardian Directory', $2, 'Guardians', $3)`,
    [req.user.school_id, `Exported ${rows.length} guardian records`, req.user.full_name || 'Staff']
  );

  return res.json({ guardians: rows });
});

// ==================== DIRECTORY ====================

router.get('/', requirePermission('guardians.view'), async (req, res) => {
  await ensureDatabaseReady();
  const { q, accountStatus, invitationStatus, page = '1', limit = '25' } = req.query;
  const params = [req.user.school_id];
  const where = [`g.school_id = $1`, `g.status = 'ACTIVE'`];

  if (q && String(q).trim()) {
    params.push(`%${String(q).trim()}%`);
    where.push(
      `(g.full_name ILIKE $${params.length} OR g.mobile ILIKE $${params.length} OR COALESCE(g.email,'') ILIKE $${params.length} OR EXISTS (
        SELECT 1 FROM student_guardians sg2 JOIN students st2 ON st2.id = sg2.student_id
        WHERE sg2.guardian_id = g.id AND sg2.status = 'ACTIVE' AND st2.full_name ILIKE $${params.length}
      ))`
    );
  }
  if (accountStatus && accountStatus !== 'ALL') {
    params.push(String(accountStatus));
    where.push(`g.account_status = $${params.length}`);
  }
  if (invitationStatus && invitationStatus !== 'ALL') {
    params.push(String(invitationStatus));
    where.push(`g.invitation_status = $${params.length}`);
  }

  const lim = Math.min(100, Math.max(1, Number(limit) || 25));
  const offset = (Math.max(1, Number(page) || 1) - 1) * lim;
  params.push(lim, offset);

  const { rows } = await query(
    `SELECT g.*,
            (SELECT COUNT(*)::int FROM student_guardians sg
             WHERE sg.guardian_id = g.id AND sg.status = 'ACTIVE') AS linked_students_count,
            COALESCE(
              (SELECT string_agg(st.full_name || ' (' || sg.relationship || ')', ', ')
               FROM student_guardians sg
               JOIN students st ON st.id = sg.student_id
               WHERE sg.guardian_id = g.id AND sg.status = 'ACTIVE'),
              ''
            ) AS linked_students_summary
     FROM guardians g
     WHERE ${where.join(' AND ')}
     ORDER BY g.created_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  return res.json({ guardians: rows });
});

router.post('/', requirePermission('guardians.create'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      firstName: z.string().trim().min(1),
      middleName: z.string().trim().optional().nullable(),
      lastName: z.string().trim().min(1),
      mobile: z.string().trim().min(7).max(25),
      altMobile: z.string().optional().nullable(),
      email: z.string().email().optional().nullable().or(z.literal('')),
      occupation: z.string().optional().nullable(),
      preferredLanguage: z.string().default('English'),
      preferredContactMethod: z.string().default('MOBILE'),
      address: z
        .object({
          currentAddress: z.string().optional().nullable(),
          city: z.string().optional().nullable(),
          state: z.string().optional().nullable(),
          postalCode: z.string().optional().nullable(),
        })
        .optional(),
      studentLinks: z
        .array(
          z.object({
            studentId: z.string().uuid(),
            relationship: z.string().default('Parent'),
            isPrimary: z.boolean().default(false),
            isEmergency: z.boolean().default(false),
            authorizedPickup: z.boolean().default(false),
          })
        )
        .default([]),
    })
    .parse(req.body);

  const schoolId = req.user.school_id;
  const fullName = [data.firstName, data.middleName, data.lastName].filter(Boolean).join(' ');

  const guardian = await withTransaction(async (client) => {
    const dup = await client.query(
      `SELECT id FROM guardians WHERE school_id = $1 AND mobile = $2`,
      [schoolId, data.mobile]
    );
    if (dup.rows.length > 0) {
      throw Object.assign(new Error(`Guardian with mobile "${data.mobile}" already exists`), {
        status: 409,
      });
    }

    const ins = await client.query(
      `INSERT INTO guardians (
         school_id, full_name, first_name, middle_name, last_name, mobile, alt_mobile,
         email, occupation, preferred_language, preferred_contact_method,
         account_status, invitation_status, status
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'NOT_ACTIVATED','NOT_INVITED','ACTIVE')
       RETURNING *`,
      [
        schoolId,
        fullName,
        data.firstName,
        data.middleName || null,
        data.lastName,
        data.mobile,
        data.altMobile || null,
        data.email || null,
        data.occupation || null,
        data.preferredLanguage,
        data.preferredContactMethod,
      ]
    );
    const g = ins.rows[0];

    if (data.address?.currentAddress) {
      await client.query(
        `INSERT INTO guardian_addresses (school_id, guardian_id, current_address, city, state, postal_code)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [
          schoolId,
          g.id,
          data.address.currentAddress,
          data.address.city || null,
          data.address.state || null,
          data.address.postalCode || null,
        ]
      );
    }

    await client.query(
      `INSERT INTO guardian_communication_preferences (school_id, guardian_id, preferred_language, preferred_contact_method)
       VALUES ($1,$2,$3,$4) ON CONFLICT (guardian_id) DO NOTHING`,
      [schoolId, g.id, data.preferredLanguage, data.preferredContactMethod]
    );

    for (const link of data.studentLinks) {
      await client.query(
        `INSERT INTO student_guardians (
           school_id, student_id, guardian_id, relationship, is_primary, is_emergency, authorized_pickup, status
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,'ACTIVE')
         ON CONFLICT (student_id, guardian_id) DO UPDATE SET
           relationship = EXCLUDED.relationship, status = 'ACTIVE'`,
        [
          schoolId,
          link.studentId,
          g.id,
          link.relationship,
          link.isPrimary,
          link.isEmergency,
          link.authorizedPickup,
        ]
      );
      await client.query(
        `INSERT INTO guardian_relationship_history (school_id, guardian_id, student_id, action, reason, changed_by, changed_by_name)
         VALUES ($1,$2,$3,'LINKED','Initial guardian registration',$4,$5)`,
        [schoolId, g.id, link.studentId, req.user.id, req.user.full_name || 'Staff']
      );
    }

    return g;
  });

  return res.status(201).json({ guardian });
});

router.get('/:id', requirePermission('guardians.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  const gId = req.params.id;

  const gRes = await query(`SELECT * FROM guardians WHERE id = $1 AND school_id = $2`, [gId, schoolId]);
  if (gRes.rows.length === 0) return res.status(404).json({ message: 'Guardian not found' });

  // Auto-expire past authorized pickups
  await query(
    `UPDATE authorized_pickups SET status = 'EXPIRED', is_authorized = FALSE
     WHERE guardian_id = $1 AND school_id = $2 AND status = 'ACTIVE' AND end_date IS NOT NULL AND end_date < CURRENT_DATE`,
    [gId, schoolId]
  );

  const [addrRes, studentsRes, invRes, prefsRes, pickupsRes, relHistRes, accHistRes] =
    await Promise.all([
      query(`SELECT * FROM guardian_addresses WHERE guardian_id = $1`, [gId]),
      query(
        `SELECT sg.*, s.admission_no, s.full_name AS student_name, s.class_name, s.section, s.status AS student_status
         FROM student_guardians sg
         JOIN students s ON s.id = sg.student_id
         WHERE sg.guardian_id = $1 AND sg.status = 'ACTIVE'
         ORDER BY sg.is_primary DESC, s.full_name ASC`,
        [gId]
      ),
      query(
        `SELECT id, channel, destination, status, expires_at, accepted_at, revoked_at, created_at
         FROM guardian_invitations WHERE guardian_id = $1 ORDER BY created_at DESC LIMIT 10`,
        [gId]
      ),
      query(`SELECT * FROM guardian_communication_preferences WHERE guardian_id = $1`, [gId]),
      query(`SELECT * FROM authorized_pickups WHERE guardian_id = $1 ORDER BY created_at DESC`, [gId]),
      query(
        `SELECT grh.*, s.full_name AS student_name
         FROM guardian_relationship_history grh
         JOIN students s ON s.id = grh.student_id
         WHERE grh.guardian_id = $1 ORDER BY grh.created_at DESC LIMIT 20`,
        [gId]
      ),
      query(
        `SELECT * FROM guardian_account_history WHERE guardian_id = $1 ORDER BY created_at DESC LIMIT 20`,
        [gId]
      ),
    ]);

  return res.json({
    guardian: gRes.rows[0],
    address: addrRes.rows[0] || null,
    linkedStudents: studentsRes.rows,
    invitations: invRes.rows,
    preferences: prefsRes.rows[0] || null,
    authorizedPickups: pickupsRes.rows,
    relationshipHistory: relHistRes.rows,
    accountHistory: accHistRes.rows,
  });
});

router.patch('/:id', requirePermission('guardians.update'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      fullName: z.string().trim().min(2).optional(),
      email: z.string().optional().nullable(),
      occupation: z.string().optional().nullable(),
      altMobile: z.string().optional().nullable(),
    })
    .parse(req.body);

  const { rows } = await query(
    `UPDATE guardians
     SET full_name = COALESCE($1, full_name),
         email = COALESCE($2, email),
         occupation = COALESCE($3, occupation),
         alt_mobile = COALESCE($4, alt_mobile),
         updated_at = NOW()
     WHERE id = $5 AND school_id = $6 RETURNING *`,
    [data.fullName || null, data.email, data.occupation, data.altMobile, req.params.id, req.user.school_id]
  );
  if (rows.length === 0) return res.status(404).json({ message: 'Guardian not found' });
  return res.json({ guardian: rows[0] });
});

// ==================== RELATIONSHIPS ====================

router.post('/:id/students', requirePermission('guardians.relationship.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      studentId: z.string().uuid(),
      relationship: z.string().min(2).default('Parent'),
      isPrimary: z.boolean().default(false),
      isEmergency: z.boolean().default(false),
      authorizedPickup: z.boolean().default(false),
    })
    .parse(req.body);

  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO student_guardians (
         school_id, student_id, guardian_id, relationship, is_primary, is_emergency, authorized_pickup, status
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,'ACTIVE')
       ON CONFLICT (student_id, guardian_id) DO UPDATE SET
         relationship = EXCLUDED.relationship, is_primary = EXCLUDED.is_primary,
         is_emergency = EXCLUDED.is_emergency, authorized_pickup = EXCLUDED.authorized_pickup,
         status = 'ACTIVE'`,
      [
        req.user.school_id,
        data.studentId,
        req.params.id,
        data.relationship,
        data.isPrimary,
        data.isEmergency,
        data.authorizedPickup,
      ]
    );
    await client.query(
      `INSERT INTO guardian_relationship_history (school_id, guardian_id, student_id, action, reason, changed_by, changed_by_name)
       VALUES ($1,$2,$3,'LINKED','Linked student to guardian',$4,$5)`,
      [req.user.school_id, req.params.id, data.studentId, req.user.id, req.user.full_name || 'Staff']
    );
  });

  return res.status(201).json({ linked: true });
});

router.delete('/:id/students/:studentId', requirePermission('guardians.relationship.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const reason = String(req.body?.reason || req.query?.reason || '').trim();
  if (reason.length < 3) {
    return res.status(400).json({ message: 'A reason (min 3 chars) is required to revoke a relationship' });
  }

  await withTransaction(async (client) => {
    await client.query(
      `UPDATE student_guardians SET status = 'REVOKED'
       WHERE guardian_id = $1 AND student_id = $2 AND school_id = $3`,
      [req.params.id, req.params.studentId, req.user.school_id]
    );
    await client.query(
      `INSERT INTO guardian_relationship_history (school_id, guardian_id, student_id, action, reason, changed_by, changed_by_name)
       VALUES ($1,$2,$3,'REVOKED',$4,$5,$6)`,
      [req.user.school_id, req.params.id, req.params.studentId, reason, req.user.id, req.user.full_name || 'Staff']
    );
  });

  return res.json({ revoked: true });
});

// ==================== INVITATIONS & ACCOUNT ACCESS ====================

router.post('/:id/invitations', requirePermission('guardians.invitation.create'), async (req, res) => {
  await ensureDatabaseReady();
  const { channel = 'SMS' } = z.object({ channel: z.enum(['SMS', 'EMAIL']).default('SMS') }).parse(req.body || {});
  const schoolId = req.user.school_id;

  const invitation = await withTransaction(async (client) => {
    const gRes = await client.query(`SELECT * FROM guardians WHERE id = $1 AND school_id = $2`, [
      req.params.id,
      schoolId,
    ]);
    if (gRes.rows.length === 0) {
      throw Object.assign(new Error('Guardian not found'), { status: 404 });
    }
    const g = gRes.rows[0];
    const destination = channel === 'EMAIL' ? g.email : g.mobile;
    if (!destination) {
      throw Object.assign(new Error(`Guardian has no ${channel.toLowerCase()} contact configured`), {
        status: 400,
      });
    }

    // Revoke any previous pending/sent invitations
    await client.query(
      `UPDATE guardian_invitations SET status = 'REVOKED', revoked_at = NOW()
       WHERE guardian_id = $1 AND status IN ('PENDING','SENT')`,
      [g.id]
    );

    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = hashInvitationToken(rawToken);
    const expiresAt = new Date(Date.now() + 72 * 3600 * 1000);

    const ins = await client.query(
      `INSERT INTO guardian_invitations (school_id, guardian_id, token_hash, channel, destination, status, expires_at, created_by)
       VALUES ($1,$2,$3,$4,$5,'SENT',$6,$7)
       RETURNING id, channel, destination, status, expires_at, created_at`,
      [schoolId, g.id, tokenHash, channel, destination, expiresAt, req.user.id]
    );

    await client.query(
      `UPDATE guardians SET invitation_status = 'INVITED', invited_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [g.id]
    );
    await client.query(
      `INSERT INTO guardian_account_history (school_id, guardian_id, action, reason, changed_by, changed_by_name)
       VALUES ($1,$2,'INVITATION_SENT',$3,$4,$5)`,
      [schoolId, g.id, `Invited via ${channel} to ${destination}`, req.user.id, req.user.full_name || 'Staff']
    );

    return ins.rows[0];
  });

  return res.status(201).json({ invitation });
});

router.post('/:id/invitations/revoke', requirePermission('guardians.invitation.revoke'), async (req, res) => {
  await ensureDatabaseReady();
  await withTransaction(async (client) => {
    await client.query(
      `UPDATE guardian_invitations SET status = 'REVOKED', revoked_at = NOW()
       WHERE guardian_id = $1 AND school_id = $2 AND status IN ('PENDING','SENT')`,
      [req.params.id, req.user.school_id]
    );
    await client.query(
      `UPDATE guardians SET invitation_status = 'REVOKED', updated_at = NOW() WHERE id = $1 AND school_id = $2`,
      [req.params.id, req.user.school_id]
    );
  });
  return res.json({ revoked: true });
});

router.post('/:id/account/suspend', requirePermission('guardians.account.suspend'), async (req, res) => {
  await ensureDatabaseReady();
  const { reason } = z.object({ reason: z.string().trim().min(3) }).parse(req.body);
  await withTransaction(async (client) => {
    await client.query(
      `UPDATE guardians SET account_status = 'SUSPENDED', updated_at = NOW() WHERE id = $1 AND school_id = $2`,
      [req.params.id, req.user.school_id]
    );
    await client.query(
      `INSERT INTO guardian_account_history (school_id, guardian_id, action, reason, changed_by, changed_by_name)
       VALUES ($1,$2,'SUSPENDED',$3,$4,$5)`,
      [req.user.school_id, req.params.id, reason, req.user.id, req.user.full_name || 'Staff']
    );
  });
  return res.json({ accountStatus: 'SUSPENDED' });
});

router.post('/:id/account/reactivate', requirePermission('guardians.account.reactivate'), async (req, res) => {
  await ensureDatabaseReady();
  await withTransaction(async (client) => {
    await client.query(
      `UPDATE guardians SET account_status = 'ACTIVE', updated_at = NOW() WHERE id = $1 AND school_id = $2`,
      [req.params.id, req.user.school_id]
    );
    await client.query(
      `INSERT INTO guardian_account_history (school_id, guardian_id, action, reason, changed_by, changed_by_name)
       VALUES ($1,$2,'REACTIVATED','Account reactivated',$3,$4)`,
      [req.user.school_id, req.params.id, req.user.id, req.user.full_name || 'Staff']
    );
  });
  return res.json({ accountStatus: 'ACTIVE' });
});

// ==================== COMMUNICATION PREFERENCES & PICKUPS ====================

router.patch('/:id/preferences', requirePermission('guardians.preferences.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      preferredLanguage: z.string().default('English'),
      preferredContactMethod: z.string().default('MOBILE'),
      smsNotifications: z.boolean().default(true),
      emailNotifications: z.boolean().default(true),
      pushNotifications: z.boolean().default(true),
      importantAnnouncements: z.boolean().default(true),
    })
    .parse(req.body);

  // Emergency notifications remain mandatory (TRUE) for student safety
  const { rows } = await query(
    `INSERT INTO guardian_communication_preferences (
       school_id, guardian_id, preferred_language, preferred_contact_method,
       sms_notifications, email_notifications, push_notifications,
       important_announcements, emergency_notifications, updated_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE,NOW())
     ON CONFLICT (guardian_id) DO UPDATE SET
       preferred_language = EXCLUDED.preferred_language,
       preferred_contact_method = EXCLUDED.preferred_contact_method,
       sms_notifications = EXCLUDED.sms_notifications,
       email_notifications = EXCLUDED.email_notifications,
       push_notifications = EXCLUDED.push_notifications,
       important_announcements = EXCLUDED.important_announcements,
       emergency_notifications = TRUE,
       updated_at = NOW()
     RETURNING *`,
    [
      req.user.school_id,
      req.params.id,
      data.preferredLanguage,
      data.preferredContactMethod,
      data.smsNotifications,
      data.emailNotifications,
      data.pushNotifications,
      data.importantAnnouncements,
    ]
  );
  return res.json({ preferences: rows[0] });
});

router.post('/:id/authorized-pickups', requirePermission('guardians.pickup.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      studentId: z.string().uuid().optional().nullable(),
      personName: z.string().trim().min(2),
      relationship: z.string().trim().min(2),
      mobile: z.string().trim().min(7),
      startDate: z.string().optional().nullable(),
      endDate: z.string().optional().nullable(),
      notes: z.string().optional().nullable(),
    })
    .parse(req.body);

  const { rows } = await query(
    `INSERT INTO authorized_pickups (
       school_id, guardian_id, student_id, person_name, relationship, mobile,
       is_authorized, start_date, end_date, notes, status
     ) VALUES ($1,$2,$3,$4,$5,$6,TRUE,$7::date,$8::date,$9,'ACTIVE') RETURNING *`,
    [
      req.user.school_id,
      req.params.id,
      data.studentId || null,
      data.personName,
      data.relationship,
      data.mobile,
      data.startDate || null,
      data.endDate || null,
      data.notes || null,
    ]
  );
  return res.status(201).json({ pickup: rows[0] });
});

router.delete('/:id/authorized-pickups/:pickupId', requirePermission('guardians.pickup.manage'), async (req, res) => {
  await ensureDatabaseReady();
  await query(
    `UPDATE authorized_pickups SET status = 'REVOKED', is_authorized = FALSE, updated_at = NOW()
     WHERE id = $1 AND guardian_id = $2 AND school_id = $3`,
    [req.params.pickupId, req.params.id, req.user.school_id]
  );
  return res.json({ revoked: true });
});

module.exports = router;
