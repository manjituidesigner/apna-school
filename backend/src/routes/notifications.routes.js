const express = require('express');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
const { ensureDatabaseReady } = require('../db/bootstrap');
const { authenticate, requirePermission } = require('../middleware/auth');
const {
  deduplicateRecipients,
  dispatchChannelNotification,
  redactSensitivePreview,
  verifyProviderWebhookSignature,
} = require('../utils/notificationsEngine');

const userNotificationsRouter = express.Router();
const schoolNotificationsRouter = express.Router();

function requireSchoolTenant(req, res, next) {
  if (!req.user?.school_id) {
    return res.status(403).json({ message: 'School tenant context is required' });
  }
  return next();
}

// ==================== USER NOTIFICATION CENTER (/api/v1/notifications) ====================

userNotificationsRouter.use(authenticate, requireSchoolTenant);

userNotificationsRouter.get('/', async (req, res) => {
  await ensureDatabaseReady();
  const status = String(req.query.status || '').trim();
  const params = [req.user.school_id, req.user.id];
  let where = `school_id = $1 AND user_id = $2 AND channel = 'IN_APP' AND archived_at IS NULL`;
  if (status === 'UNREAD') where += ` AND read_at IS NULL`;
  else if (status === 'READ') where += ` AND read_at IS NOT NULL`;

  const r = await query(
    `SELECT * FROM notification_deliveries WHERE ${where} ORDER BY created_at DESC LIMIT 100`,
    params
  );
  res.json({ notifications: r.rows });
});

userNotificationsRouter.get('/unread-count', async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT COUNT(*)::int AS unread_count
     FROM notification_deliveries
     WHERE school_id = $1 AND user_id = $2 AND channel = 'IN_APP' AND read_at IS NULL AND archived_at IS NULL`,
    [req.user.school_id, req.user.id]
  );
  res.json({ unreadCount: r.rows[0]?.unread_count || 0 });
});

userNotificationsRouter.post('/:id/read', async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `UPDATE notification_deliveries SET read_at = COALESCE(read_at, NOW()), status = 'READ'
     WHERE id = $1 AND school_id = $2 AND user_id = $3 RETURNING *`,
    [req.params.id, req.user.school_id, req.user.id]
  );
  if (r.rows.length === 0) return res.status(404).json({ message: 'Notification not found' });
  res.json({ notification: r.rows[0] });
});

userNotificationsRouter.post('/:id/unread', async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `UPDATE notification_deliveries SET read_at = NULL, status = 'DELIVERED'
     WHERE id = $1 AND school_id = $2 AND user_id = $3 RETURNING *`,
    [req.params.id, req.user.school_id, req.user.id]
  );
  if (r.rows.length === 0) return res.status(404).json({ message: 'Notification not found' });
  res.json({ notification: r.rows[0] });
});

userNotificationsRouter.post('/read-all', async (req, res) => {
  await ensureDatabaseReady();
  await query(
    `UPDATE notification_deliveries SET read_at = NOW(), status = 'READ'
     WHERE school_id = $1 AND user_id = $2 AND channel = 'IN_APP' AND read_at IS NULL`,
    [req.user.school_id, req.user.id]
  );
  res.json({ success: true });
});

userNotificationsRouter.post('/:id/archive', async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `UPDATE notification_deliveries SET archived_at = NOW()
     WHERE id = $1 AND school_id = $2 AND user_id = $3 RETURNING *`,
    [req.params.id, req.user.school_id, req.user.id]
  );
  if (r.rows.length === 0) return res.status(404).json({ message: 'Notification not found' });
  res.json({ notification: r.rows[0] });
});

userNotificationsRouter.post('/:id/acknowledge', async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `UPDATE notification_deliveries SET acknowledged_at = COALESCE(acknowledged_at, NOW()), read_at = COALESCE(read_at, NOW())
     WHERE id = $1 AND school_id = $2 AND user_id = $3 RETURNING *`,
    [req.params.id, req.user.school_id, req.user.id]
  );
  if (r.rows.length === 0) return res.status(404).json({ message: 'Notification not found' });
  res.json({ notification: r.rows[0] });
});

userNotificationsRouter.get('/preferences', async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT * FROM notification_preferences WHERE school_id = $1 AND user_id = $2`,
    [req.user.school_id, req.user.id]
  );
  res.json({
    preferences: r.rows[0] || {
      in_app_enabled: true,
      push_enabled: true,
      email_enabled: true,
      sms_enabled: true,
      preferred_language: 'en',
      quiet_hours_start: null,
      quiet_hours_end: null,
    },
  });
});

userNotificationsRouter.patch('/preferences', async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    inAppEnabled: z.boolean().default(true),
    pushEnabled: z.boolean().default(true),
    emailEnabled: z.boolean().default(true),
    smsEnabled: z.boolean().default(true),
    preferredLanguage: z.enum(['en', 'hi', 'pa']).default('en'),
    quietHoursStart: z.string().nullable().optional(),
    quietHoursEnd: z.string().nullable().optional(),
  });
  const d = schema.parse(req.body);
  const r = await query(
    `INSERT INTO notification_preferences (
       school_id, user_id, in_app_enabled, push_enabled, email_enabled, sms_enabled,
       preferred_language, quiet_hours_start, quiet_hours_end, updated_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NOW())
     ON CONFLICT (school_id, user_id) DO UPDATE SET
       in_app_enabled = EXCLUDED.in_app_enabled,
       push_enabled = EXCLUDED.push_enabled,
       email_enabled = EXCLUDED.email_enabled,
       sms_enabled = EXCLUDED.sms_enabled,
       preferred_language = EXCLUDED.preferred_language,
       quiet_hours_start = EXCLUDED.quiet_hours_start,
       quiet_hours_end = EXCLUDED.quiet_hours_end,
       updated_at = NOW()
     RETURNING *`,
    [
      req.user.school_id,
      req.user.id,
      d.inAppEnabled,
      d.pushEnabled,
      d.emailEnabled,
      d.smsEnabled,
      d.preferredLanguage,
      d.quietHoursStart || null,
      d.quietHoursEnd || null,
    ]
  );
  res.json({ preferences: r.rows[0] });
});

userNotificationsRouter.post('/devices/register', async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({ platform: z.enum(['ANDROID', 'IOS', 'WEB']).default('ANDROID'), pushToken: z.string().min(6) });
  const d = schema.parse(req.body);
  const r = await query(
    `INSERT INTO notification_devices (school_id, user_id, platform, push_token, is_active, last_seen_at)
     VALUES ($1,$2,$3,$4,TRUE,NOW())
     ON CONFLICT (user_id, push_token) DO UPDATE SET is_active = TRUE, last_seen_at = NOW()
     RETURNING *`,
    [req.user.school_id, req.user.id, d.platform, d.pushToken.trim()]
  );
  res.status(201).json({ device: r.rows[0] });
});

userNotificationsRouter.delete('/devices/:id', async (req, res) => {
  await ensureDatabaseReady();
  await query(`UPDATE notification_devices SET is_active = FALSE WHERE id = $1 AND user_id = $2`, [req.params.id, req.user.id]);
  res.json({ success: true });
});

// ==================== SCHOOL ADMIN NOTIFICATIONS (/api/v1/school/notifications) ====================

schoolNotificationsRouter.use(authenticate, requireSchoolTenant);

schoolNotificationsRouter.get('/dashboard', requirePermission('notifications.view'), async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;

  const [delivRes, campRes, channelRes, recentCampRes] = await Promise.all([
    query(
      `SELECT
         COUNT(*)::int AS total_sent,
         COUNT(*) FILTER (WHERE status IN ('DELIVERED', 'READ'))::int AS delivered,
         COUNT(*) FILTER (WHERE status IN ('QUEUED', 'PROCESSING'))::int AS pending,
         COUNT(*) FILTER (WHERE status = 'FAILED')::int AS failed,
         COUNT(*) FILTER (WHERE read_at IS NOT NULL)::int AS read_count,
         COUNT(*) FILTER (WHERE read_at IS NULL AND channel = 'IN_APP')::int AS unread_count,
         COUNT(*) FILTER (WHERE status = 'CANCELLED')::int AS cancelled
       FROM notification_deliveries WHERE school_id = $1`,
      [schoolId]
    ),
    query(
      `SELECT COUNT(*) FILTER (WHERE status = 'SCHEDULED')::int AS scheduled_count
       FROM notification_campaigns WHERE school_id = $1`,
      [schoolId]
    ),
    query(
      `SELECT channel,
              COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE status IN ('DELIVERED','READ','SENT'))::int AS success_count,
              COUNT(*) FILTER (WHERE status = 'FAILED')::int AS failed_count
       FROM notification_deliveries WHERE school_id = $1
       GROUP BY channel`,
      [schoolId]
    ),
    query(
      `SELECT * FROM notification_campaigns WHERE school_id = $1 ORDER BY created_at DESC LIMIT 8`,
      [schoolId]
    ),
  ]);

  const d = delivRes.rows[0] || {};
  res.json({
    stats: {
      totalSent: d.total_sent || 0,
      delivered: d.delivered || 0,
      pending: d.pending || 0,
      failed: d.failed || 0,
      readCount: d.read_count || 0,
      unreadCount: d.unread_count || 0,
      scheduledCount: campRes.rows[0]?.scheduled_count || 0,
      cancelled: d.cancelled || 0,
    },
    channelPerformance: channelRes.rows,
    recentCampaigns: recentCampRes.rows,
  });
});

schoolNotificationsRouter.get('/categories', requirePermission('notifications.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(`SELECT * FROM notification_categories WHERE school_id = $1 ORDER BY name ASC`, [req.user.school_id]);
  res.json({ categories: r.rows });
});

schoolNotificationsRouter.post('/categories', requirePermission('notifications.categories.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({ name: z.string().min(2).max(120), description: z.string().optional(), defaultPriority: z.string().default('NORMAL') });
  const d = schema.parse(req.body);
  const r = await query(
    `INSERT INTO notification_categories (school_id, name, description, default_priority)
     VALUES ($1,$2,$3,$4) ON CONFLICT (school_id, name) DO UPDATE SET description = EXCLUDED.description RETURNING *`,
    [req.user.school_id, d.name.trim(), d.description || null, d.defaultPriority]
  );
  res.status(201).json({ category: r.rows[0] });
});

schoolNotificationsRouter.get('/templates', requirePermission('notifications.templates.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(`SELECT * FROM notification_templates WHERE school_id = $1 ORDER BY name ASC`, [req.user.school_id]);
  res.json({ templates: r.rows });
});

schoolNotificationsRouter.post('/templates', requirePermission('notifications.templates.manage'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    name: z.string().min(2).max(150),
    channel: z.enum(['IN_APP', 'PUSH', 'EMAIL', 'SMS', 'WHATSAPP']).default('IN_APP'),
    language: z.enum(['en', 'hi', 'pa']).default('en'),
    subject: z.string().optional(),
    body: z.string().min(2),
  });
  const d = schema.parse(req.body);
  const r = await query(
    `INSERT INTO notification_templates (school_id, name, channel, language, subject, body)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (school_id, name, channel, language) DO UPDATE SET
       subject = EXCLUDED.subject, body = EXCLUDED.body, version = notification_templates.version + 1
     RETURNING *`,
    [req.user.school_id, d.name.trim(), d.channel, d.language, d.subject || null, d.body]
  );
  res.status(201).json({ template: r.rows[0] });
});

schoolNotificationsRouter.get('/announcements', requirePermission('announcements.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(`SELECT * FROM notification_announcements WHERE school_id = $1 ORDER BY created_at DESC LIMIT 100`, [req.user.school_id]);
  res.json({ announcements: r.rows });
});

schoolNotificationsRouter.post('/announcements', requirePermission('announcements.create'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    title: z.string().min(2).max(255),
    description: z.string().min(3),
    priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).default('NORMAL'),
    targetAudience: z.string().default('ENTIRE_SCHOOL'),
    publishNow: z.boolean().default(true),
  });
  const d = schema.parse(req.body);
  const status = d.publishNow ? 'PUBLISHED' : 'DRAFT';
  const r = await query(
    `INSERT INTO notification_announcements (school_id, title, description, priority, target_audience, status, published_at, author_user_id)
     VALUES ($1,$2,$3,$4,$5,$6,CASE WHEN $6 = 'PUBLISHED' THEN NOW() ELSE NULL END,$7) RETURNING *`,
    [req.user.school_id, d.title.trim(), d.description.trim(), d.priority, d.targetAudience, status, req.user.id]
  );
  res.status(201).json({ announcement: r.rows[0] });
});

schoolNotificationsRouter.get('/campaigns', requirePermission('notifications.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(`SELECT * FROM notification_campaigns WHERE school_id = $1 ORDER BY created_at DESC LIMIT 100`, [req.user.school_id]);
  res.json({ campaigns: r.rows });
});

schoolNotificationsRouter.post('/campaigns', requirePermission('notifications.send'), async (req, res) => {
  await ensureDatabaseReady();
  const schema = z.object({
    title: z.string().min(2).max(255),
    message: z.string().min(2),
    priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).default('NORMAL'),
    targetAudience: z.enum(['ENTIRE_SCHOOL', 'PARENTS', 'STUDENTS', 'STAFF']).default('ENTIRE_SCHOOL'),
    channels: z.array(z.enum(['IN_APP', 'PUSH', 'EMAIL', 'SMS'])).default(['IN_APP']),
    requiresAcknowledgement: z.boolean().default(false),
    isSensitive: z.boolean().default(false),
    sendNow: z.boolean().default(true),
  });
  const d = schema.parse(req.body);
  const schoolId = req.user.school_id;

  const result = await withTransaction(async (client) => {
    // Resolve school-scoped recipients safely from users table
    const usersRes = await client.query(
      `SELECT u.id FROM users u
       WHERE u.school_id = $1 AND u.status = 'ACTIVE'`,
      [schoolId]
    );
    const recipients = deduplicateRecipients([usersRes.rows]);

    const campRes = await client.query(
      `INSERT INTO notification_campaigns (
         school_id, title, message, priority, target_audience, channels, status,
         requires_acknowledgement, is_sensitive, total_recipients, created_by
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [
        schoolId,
        d.title.trim(),
        d.message.trim(),
        d.priority,
        d.targetAudience,
        JSON.stringify(d.channels),
        d.sendNow ? 'SENT' : 'DRAFT',
        d.requiresAcknowledgement,
        d.isSensitive,
        recipients.length,
        req.user.id,
      ]
    );
    const campaign = campRes.rows[0];

    if (d.sendNow) {
      for (const rec of recipients) {
        for (const channel of d.channels) {
          const idempKey = `${campaign.id}:${rec.id}:${channel}`;
          const content =
            channel === 'PUSH' ? redactSensitivePreview({ isSensitive: d.isSensitive, title: d.title, body: d.message }) : { title: d.title, body: d.message };
          const outcome = dispatchChannelNotification({
            channel,
            providerConfigured: channel === 'IN_APP',
          });
          await client.query(
            `INSERT INTO notification_deliveries (
               school_id, campaign_id, user_id, title, body, channel, priority, status, provider_ref, error_message, idempotency_key
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
             ON CONFLICT (idempotency_key) DO NOTHING`,
            [
              schoolId,
              campaign.id,
              rec.id,
              content.title,
              content.body,
              channel,
              d.priority,
              outcome.status,
              outcome.providerRef,
              outcome.error || null,
              idempKey,
            ]
          );
        }
      }
    }

    return { campaign };
  });

  res.status(201).json(result);
});

schoolNotificationsRouter.get('/deliveries', requirePermission('notifications.deliveries.view'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `SELECT d.*, u.full_name AS recipient_name
     FROM notification_deliveries d
     LEFT JOIN users u ON u.id = d.user_id
     WHERE d.school_id = $1 ORDER BY d.created_at DESC LIMIT 200`,
    [req.user.school_id]
  );
  res.json({ deliveries: r.rows });
});

schoolNotificationsRouter.post('/deliveries/:id/retry', requirePermission('notifications.deliveries.retry'), async (req, res) => {
  await ensureDatabaseReady();
  const r = await query(
    `UPDATE notification_deliveries
     SET retry_count = retry_count + 1, status = 'QUEUED', error_message = NULL
     WHERE id = $1 AND school_id = $2 AND status = 'FAILED' RETURNING *`,
    [req.params.id, req.user.school_id]
  );
  if (r.rows.length === 0) return res.status(404).json({ message: 'Failed delivery not found' });
  res.json({ delivery: r.rows[0] });
});

module.exports = {
  userNotificationsRouter,
  schoolNotificationsRouter,
};
