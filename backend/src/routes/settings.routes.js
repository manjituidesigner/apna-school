const express = require('express');
const { z } = require('zod');
const { query, withTransaction } = require('../config/db');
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

const SETTINGS_TABLES = [
  'school_settings',
  'school_localization_settings',
  'school_academic_preferences',
  'school_attendance_settings',
  'school_notification_settings',
  'school_security_settings',
  'school_privacy_settings',
  'school_workflow_settings',
  'school_system_preferences',
];

async function ensureSettingsInitialized(schoolId, client = null) {
  const exec = client ? client.query.bind(client) : query;
  for (const tbl of SETTINGS_TABLES) {
    await exec(`INSERT INTO ${tbl} (school_id) VALUES ($1) ON CONFLICT (school_id) DO NOTHING`, [
      schoolId,
    ]);
  }
}

async function recordAudit(client, req, section, action, changes) {
  const exec = client ? client.query.bind(client) : query;
  await exec(
    `INSERT INTO school_setting_history (school_id, section, action, changes, changed_by, changed_by_name)
     VALUES ($1, $2, $3, $4::jsonb, $5, $6)`,
    [
      req.user.school_id,
      section,
      action,
      JSON.stringify(changes || {}),
      req.user.id || null,
      req.user.full_name || req.user.mobile || 'School Admin',
    ]
  );
  await exec(
    `INSERT INTO activity_logs (school_id, title, description, department, actor_name)
     VALUES ($1, $2, $3, 'Settings', $4)`,
    [
      req.user.school_id,
      `Updated ${section} settings`,
      `${action} applied to ${section}`,
      req.user.full_name || req.user.mobile || 'School Admin',
    ]
  );
}

// ==================== GET ALL SETTINGS & OVERVIEW ====================

router.get('/settings', async (req, res) => {
  await ensureDatabaseReady();
  const schoolId = req.user.school_id;
  await ensureSettingsInitialized(schoolId);

  const [
    schoolRes,
    generalRes,
    locRes,
    acadRes,
    attRes,
    notifRes,
    secRes,
    privRes,
    wfRes,
    sysRes,
    sessionsRes,
    holidaysRes,
    workingDaysRes,
    lastAuditRes,
  ] = await Promise.all([
    query(`SELECT id, name, official_name, logo_url, theme_config FROM schools WHERE id = $1`, [
      schoolId,
    ]),
    query(`SELECT * FROM school_settings WHERE school_id = $1`, [schoolId]),
    query(`SELECT * FROM school_localization_settings WHERE school_id = $1`, [schoolId]),
    query(`SELECT * FROM school_academic_preferences WHERE school_id = $1`, [schoolId]),
    query(`SELECT * FROM school_attendance_settings WHERE school_id = $1`, [schoolId]),
    query(`SELECT * FROM school_notification_settings WHERE school_id = $1`, [schoolId]),
    query(`SELECT * FROM school_security_settings WHERE school_id = $1`, [schoolId]),
    query(`SELECT * FROM school_privacy_settings WHERE school_id = $1`, [schoolId]),
    query(`SELECT * FROM school_workflow_settings WHERE school_id = $1`, [schoolId]),
    query(`SELECT * FROM school_system_preferences WHERE school_id = $1`, [schoolId]),
    query(`SELECT id, name, is_active FROM academic_sessions WHERE school_id = $1 ORDER BY start_date DESC`, [
      schoolId,
    ]),
    query(`SELECT COUNT(*)::int AS cnt FROM school_holidays WHERE school_id = $1`, [schoolId]),
    query(`SELECT COUNT(*)::int AS cnt FROM school_working_days WHERE school_id = $1`, [schoolId]),
    query(
      `SELECT section, changed_by_name, created_at FROM school_setting_history
       WHERE school_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [schoolId]
    ),
  ]);

  const school = schoolRes.rows[0] || {};
  const general = generalRes.rows[0] || {};
  const hasActiveSession = sessionsRes.rows.some((s) => s.is_active);
  const hasCalendar =
    (holidaysRes.rows[0]?.cnt ?? 0) > 0 || (workingDaysRes.rows[0]?.cnt ?? 0) > 0;
  const hasBranding = Boolean(school.logo_url || (school.theme_config && Object.keys(school.theme_config).length > 0));
  const hasProfile = Boolean(school.name && (general.display_name || school.official_name));

  const statuses = [
    { key: 'profile', label: 'School Profile Status', completed: hasProfile, targetTab: 'schools' },
    { key: 'branding', label: 'Branding Status', completed: hasBranding, targetTab: 'theme' },
    { key: 'session', label: 'Academic Session Status', completed: hasActiveSession, targetTab: 'sessions' },
    { key: 'calendar', label: 'Calendar Configuration Status', completed: hasCalendar, targetTab: 'calendar' },
    { key: 'security', label: 'Security Configuration Status', completed: Boolean(secRes.rows[0]?.updated_by), targetSection: 'security' },
    { key: 'notifications', label: 'Notification Configuration Status', completed: Boolean(notifRes.rows[0]?.updated_by), targetSection: 'notifications' },
  ];

  const completedCount = statuses.filter((s) => s.completed).length;
  const completionPercentage = Math.round((completedCount / statuses.length) * 100);

  return res.json({
    overview: {
      completionPercentage,
      completedCount,
      totalCount: statuses.length,
      statuses,
      lastUpdated: lastAuditRes.rows[0] || null,
    },
    general,
    localization: locRes.rows[0],
    academic: acadRes.rows[0],
    attendance: attRes.rows[0],
    notifications: notifRes.rows[0],
    security: secRes.rows[0],
    privacy: privRes.rows[0],
    workflows: wfRes.rows[0],
    system: sysRes.rows[0],
    sessions: sessionsRes.rows,
    platformSecurityBounds: {
      sessionTimeoutMins: { min: 15, max: 240 },
      maxLoginAttempts: { min: 3, max: 10 },
      otpExpiryMins: { min: 2, max: 15 },
      otpResendCooldownSecs: { min: 30, max: 120 },
      accountLockoutMins: { min: 5, max: 60 },
    },
  });
});

// ==================== SECTION UPDATES ====================

router.put('/settings/general', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      displayName: z.string().trim().max(150).optional().nullable(),
      officialName: z.string().trim().max(200).optional().nullable(),
      defaultLanguage: z.string().trim().min(2).max(40).default('English'),
      secondaryLanguage: z.string().trim().max(40).optional().nullable(),
      defaultCurrency: z.string().trim().min(2).max(15).default('INR'),
      country: z.string().trim().min(2).max(80).default('India'),
      timezone: z.string().trim().min(2).max(60).default('Asia/Kolkata'),
      dateFormat: z.string().trim().min(4).max(30).default('DD/MM/YYYY'),
      timeFormat: z.enum(['12-hour', '24-hour']).default('12-hour'),
      numberFormat: z.string().trim().min(2).max(30).default('en-IN'),
      firstDayOfWeek: z.enum(['Monday', 'Sunday', 'Saturday']).default('Monday'),
      defaultAcademicSessionId: z.string().uuid().optional().nullable(),
    })
    .parse(req.body);

  const updated = await withTransaction(async (client) => {
    await ensureSettingsInitialized(req.user.school_id, client);
    const { rows } = await client.query(
      `UPDATE school_settings
       SET display_name = $1, official_name = $2, default_language = $3, secondary_language = $4,
           default_currency = $5, country = $6, timezone = $7, date_format = $8, time_format = $9,
           number_format = $10, first_day_of_week = $11, default_academic_session_id = $12,
           updated_by = $13, updated_at = NOW()
       WHERE school_id = $14 RETURNING *`,
      [
        data.displayName || null,
        data.officialName || null,
        data.defaultLanguage,
        data.secondaryLanguage || null,
        data.defaultCurrency,
        data.country,
        data.timezone,
        data.dateFormat,
        data.timeFormat,
        data.numberFormat,
        data.firstDayOfWeek,
        data.defaultAcademicSessionId || null,
        req.user.id,
        req.user.school_id,
      ]
    );
    await recordAudit(client, req, 'general', 'UPDATE', data);
    return rows[0];
  });

  return res.json({ general: updated });
});

router.put('/settings/localization', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      supportedLanguages: z.array(z.string().trim().min(2)).min(1).default(['English', 'Hindi', 'Punjabi']),
      allowUserLanguageOverride: z.boolean().default(true),
      dateLocalization: z.boolean().default(true),
      numberLocalization: z.boolean().default(true),
      currencyFormatting: z.boolean().default(true),
      timezoneAwareDisplay: z.boolean().default(true),
      translationOverrides: z.record(z.string(), z.string()).default({}),
    })
    .parse(req.body);

  const updated = await withTransaction(async (client) => {
    await ensureSettingsInitialized(req.user.school_id, client);
    const { rows } = await client.query(
      `UPDATE school_localization_settings
       SET supported_languages = $1::jsonb, allow_user_language_override = $2,
           date_localization = $3, number_localization = $4, currency_formatting = $5,
           timezone_aware_display = $6, translation_overrides = $7::jsonb,
           updated_by = $8, updated_at = NOW()
       WHERE school_id = $9 RETURNING *`,
      [
        JSON.stringify(data.supportedLanguages),
        data.allowUserLanguageOverride,
        data.dateLocalization,
        data.numberLocalization,
        data.currencyFormatting,
        data.timezoneAwareDisplay,
        JSON.stringify(data.translationOverrides),
        req.user.id,
        req.user.school_id,
      ]
    );
    await recordAudit(client, req, 'localization', 'UPDATE', data);
    return rows[0];
  });

  return res.json({ localization: updated });
});

router.put('/settings/academic', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      defaultPromotionBehavior: z.enum(['MANUAL_REVIEW', 'AUTO_PROMOTE_ELIGIBLE', 'PRINCIPAL_APPROVAL']).default('MANUAL_REVIEW'),
      attendanceWorkingDayRules: z.enum(['CALENDAR_BASED', 'STRICT_WEEKDAY', 'CUSTOM']).default('CALENDAR_BASED'),
      examGradingPreference: z.enum(['PERCENTAGE_AND_GRADE', 'GRADE_ONLY', 'CGPA', 'MARKS_ONLY']).default('PERCENTAGE_AND_GRADE'),
      resultPublicationPreference: z.enum(['ADMIN_APPROVAL', 'DIRECT_BY_CLASS_TEACHER', 'SCHEDULED']).default('ADMIN_APPROVAL'),
      studentRankingVisibility: z.enum(['DISABLED', 'CLASS_ONLY', 'SCHOOL_WIDE', 'AUTHORIZED_USERS_ONLY']).default('DISABLED'),
      parentResultAccess: z.boolean().default(true),
      homeworkVisibility: z.enum(['STUDENTS_AND_PARENTS', 'STUDENTS_ONLY', 'STAFF_ONLY']).default('STUDENTS_AND_PARENTS'),
      classworkVisibility: z.enum(['STUDENTS_AND_PARENTS', 'STUDENTS_ONLY', 'STAFF_ONLY']).default('STUDENTS_AND_PARENTS'),
      syllabusProgressVisibility: z.enum(['STUDENTS_AND_PARENTS', 'STUDENTS_ONLY', 'STAFF_ONLY']).default('STUDENTS_AND_PARENTS'),
    })
    .parse(req.body);

  const updated = await withTransaction(async (client) => {
    await ensureSettingsInitialized(req.user.school_id, client);
    const { rows } = await client.query(
      `UPDATE school_academic_preferences
       SET default_promotion_behavior = $1, attendance_working_day_rules = $2,
           exam_grading_preference = $3, result_publication_preference = $4,
           student_ranking_visibility = $5, parent_result_access = $6,
           homework_visibility = $7, classwork_visibility = $8,
           syllabus_progress_visibility = $9, updated_by = $10, updated_at = NOW()
       WHERE school_id = $11 RETURNING *`,
      [
        data.defaultPromotionBehavior,
        data.attendanceWorkingDayRules,
        data.examGradingPreference,
        data.resultPublicationPreference,
        data.studentRankingVisibility,
        data.parentResultAccess,
        data.homeworkVisibility,
        data.classworkVisibility,
        data.syllabusProgressVisibility,
        req.user.id,
        req.user.school_id,
      ]
    );
    await recordAudit(client, req, 'academic', 'UPDATE', data);
    return rows[0];
  });

  return res.json({ academic: updated });
});

router.put('/settings/attendance', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      markingMethod: z.enum(['DAILY', 'PERIOD_WISE', 'BIOMETRIC_ASSISTED']).default('DAILY'),
      defaultStatus: z.enum(['UNMARKED', 'PRESENT', 'LATE', 'HALF_DAY', 'ON_LEAVE']).default('UNMARKED'),
      cutoffTime: z.string().trim().min(4).max(20).default('10:30'),
      lateArrivalThresholdMins: z.number().int().min(5).max(120).default(15),
      halfDayRules: z.string().trim().max(60).default('BEFORE_12_30'),
      correctionPermission: z.enum(['CLASS_TEACHER_SAME_DAY', 'ADMIN_ONLY', 'TEACHER_WITH_APPROVAL']).default('CLASS_TEACHER_SAME_DAY'),
      lockingPolicy: z.enum(['LOCK_SAME_DAY', 'LOCK_AFTER_48_HOURS', 'LOCK_END_OF_MONTH']).default('LOCK_AFTER_48_HOURS'),
      parentAbsenceNotification: z.boolean().default(true),
      reminderSchedule: z.string().trim().max(40).default('10:00'),
    })
    .parse(req.body);

  const updated = await withTransaction(async (client) => {
    await ensureSettingsInitialized(req.user.school_id, client);
    const { rows } = await client.query(
      `UPDATE school_attendance_settings
       SET marking_method = $1, default_status = $2, cutoff_time = $3,
           late_arrival_threshold_mins = $4, half_day_rules = $5, correction_permission = $6,
           locking_policy = $7, parent_absence_notification = $8, reminder_schedule = $9,
           auto_mark_absent_disabled = TRUE, updated_by = $10, updated_at = NOW()
       WHERE school_id = $11 RETURNING *`,
      [
        data.markingMethod,
        data.defaultStatus,
        data.cutoffTime,
        data.lateArrivalThresholdMins,
        data.halfDayRules,
        data.correctionPermission,
        data.lockingPolicy,
        data.parentAbsenceNotification,
        data.reminderSchedule,
        req.user.id,
        req.user.school_id,
      ]
    );
    await recordAudit(client, req, 'attendance', 'UPDATE', data);
    return rows[0];
  });

  return res.json({ attendance: updated });
});

router.put('/settings/notifications', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      channelInApp: z.boolean().default(true),
      channelPush: z.boolean().default(true),
      channelEmail: z.boolean().default(true),
      channelSms: z.boolean().default(false),
      parentNotifications: z.boolean().default(true),
      studentNotifications: z.boolean().default(true),
      teacherNotifications: z.boolean().default(true),
      staffNotifications: z.boolean().default(true),
      attendanceAlerts: z.boolean().default(true),
      homeworkAlerts: z.boolean().default(true),
      feeReminders: z.boolean().default(true),
      leaveApprovalUpdates: z.boolean().default(true),
      holidayAnnouncements: z.boolean().default(true),
      examNotifications: z.boolean().default(true),
      eventNotifications: z.boolean().default(true),
      quietHoursStart: z.string().trim().max(10).default('21:00'),
      quietHoursEnd: z.string().trim().max(10).default('07:00'),
      deliveryPreference: z.enum(['IMMEDIATE', 'BATCHED_DIGEST', 'RESPECT_QUIET_HOURS']).default('IMMEDIATE'),
      defaultRecipientGroups: z.array(z.string()).default(['PARENTS', 'TEACHERS']),
    })
    .parse(req.body);

  const updated = await withTransaction(async (client) => {
    await ensureSettingsInitialized(req.user.school_id, client);
    const { rows } = await client.query(
      `UPDATE school_notification_settings
       SET channel_in_app = $1, channel_push = $2, channel_email = $3, channel_sms = $4,
           parent_notifications = $5, student_notifications = $6, teacher_notifications = $7,
           staff_notifications = $8, attendance_alerts = $9, homework_alerts = $10,
           fee_reminders = $11, leave_approval_updates = $12, holiday_announcements = $13,
           exam_notifications = $14, event_notifications = $15, quiet_hours_start = $16,
           quiet_hours_end = $17, delivery_preference = $18, default_recipient_groups = $19::jsonb,
           updated_by = $20, updated_at = NOW()
       WHERE school_id = $21 RETURNING *`,
      [
        data.channelInApp,
        data.channelPush,
        data.channelEmail,
        data.channelSms,
        data.parentNotifications,
        data.studentNotifications,
        data.teacherNotifications,
        data.staffNotifications,
        data.attendanceAlerts,
        data.homeworkAlerts,
        data.feeReminders,
        data.leaveApprovalUpdates,
        data.holidayAnnouncements,
        data.examNotifications,
        data.eventNotifications,
        data.quietHoursStart,
        data.quietHoursEnd,
        data.deliveryPreference,
        JSON.stringify(data.defaultRecipientGroups),
        req.user.id,
        req.user.school_id,
      ]
    );
    await recordAudit(client, req, 'notifications', 'UPDATE', data);
    return rows[0];
  });

  return res.json({ notifications: updated });
});

router.put('/settings/security', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  // Platform-wide security bounds enforced centrally: schools cannot weaken limits
  const data = z
    .object({
      sessionTimeoutMins: z.number().int().min(15).max(240).default(60),
      maxLoginAttempts: z.number().int().min(3).max(10).default(5),
      otpExpiryMins: z.number().int().min(2).max(15).default(5),
      otpResendCooldownSecs: z.number().int().min(30).max(120).default(45),
      accountLockoutMins: z.number().int().min(5).max(60).default(15),
      allowedAuthMethods: z.array(z.enum(['MOBILE_OTP', 'EMAIL_OTP'])).min(1).default(['MOBILE_OTP']),
      activeSessionVisibility: z.boolean().default(true),
      deviceSessionManagement: z.boolean().default(true),
      loginHistoryEnabled: z.boolean().default(true),
      suspiciousLoginAlerts: z.boolean().default(true),
    })
    .parse(req.body);

  const updated = await withTransaction(async (client) => {
    await ensureSettingsInitialized(req.user.school_id, client);
    const { rows } = await client.query(
      `UPDATE school_security_settings
       SET session_timeout_mins = $1, max_login_attempts = $2, otp_expiry_mins = $3,
           otp_resend_cooldown_secs = $4, account_lockout_mins = $5,
           allowed_auth_methods = $6::jsonb, active_session_visibility = $7,
           device_session_management = $8, login_history_enabled = $9,
           suspicious_login_alerts = $10, updated_by = $11, updated_at = NOW()
       WHERE school_id = $12 RETURNING *`,
      [
        data.sessionTimeoutMins,
        data.maxLoginAttempts,
        data.otpExpiryMins,
        data.otpResendCooldownSecs,
        data.accountLockoutMins,
        JSON.stringify(data.allowedAuthMethods),
        data.activeSessionVisibility,
        data.deviceSessionManagement,
        data.loginHistoryEnabled,
        data.suspiciousLoginAlerts,
        req.user.id,
        req.user.school_id,
      ]
    );
    await recordAudit(client, req, 'security', 'UPDATE', data);
    return rows[0];
  });

  return res.json({ security: updated });
});

router.put('/settings/users', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      defaultNewEmployeeRole: z.string().trim().min(2).max(60).default('SCHOOL_STAFF'),
      defaultParentAccess: z.boolean().default(true),
      studentAccountAvailability: z.boolean().default(true),
      employeeInvitationPolicy: z.enum(['ADMIN_INVITE_ONLY', 'DEPARTMENT_HEAD_RECOMMEND']).default('ADMIN_INVITE_ONLY'),
      parentStudentLinkingApproval: z.boolean().default(true),
      roleAssignmentApproval: z.boolean().default(true),
      accountActivationPolicy: z.enum(['VERIFIED_ADMIN_APPROVAL', 'AUTO_ON_OTP_VERIFY']).default('VERIFIED_ADMIN_APPROVAL'),
    })
    .parse(req.body);

  const updated = await withTransaction(async (client) => {
    await ensureSettingsInitialized(req.user.school_id, client);
    const { rows } = await client.query(
      `UPDATE school_security_settings
       SET default_new_employee_role = $1, default_parent_access = $2,
           student_account_availability = $3, employee_invitation_policy = $4,
           parent_student_linking_approval = $5, role_assignment_approval = $6,
           account_activation_policy = $7, updated_by = $8, updated_at = NOW()
       WHERE school_id = $9 RETURNING *`,
      [
        data.defaultNewEmployeeRole,
        data.defaultParentAccess,
        data.studentAccountAvailability,
        data.employeeInvitationPolicy,
        data.parentStudentLinkingApproval,
        data.roleAssignmentApproval,
        data.accountActivationPolicy,
        req.user.id,
        req.user.school_id,
      ]
    );
    await recordAudit(client, req, 'users', 'UPDATE', data);
    return rows[0];
  });

  return res.json({ users: updated });
});

router.put('/settings/privacy', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      documentRetentionDays: z.number().int().min(365).max(3650).default(1825),
      auditLogRetentionDays: z.number().int().min(90).max(3650).default(365),
      dataExportPermission: z.enum(['SCHOOL_SUPER_ADMIN_ONLY', 'AUTHORIZED_OFFICE_STAFF']).default('SCHOOL_SUPER_ADMIN_ONLY'),
      requireExportApproval: z.boolean().default(true),
      allowStudentExport: z.boolean().default(true),
      allowEmployeeExport: z.boolean().default(true),
      privacyNoticeEnabled: z.boolean().default(true),
    })
    .parse(req.body);

  const updated = await withTransaction(async (client) => {
    await ensureSettingsInitialized(req.user.school_id, client);
    const { rows } = await client.query(
      `UPDATE school_privacy_settings
       SET document_retention_days = $1, audit_log_retention_days = $2,
           data_export_permission = $3, require_export_approval = $4,
           allow_student_export = $5, allow_employee_export = $6,
           privacy_notice_enabled = $7, updated_by = $8, updated_at = NOW()
       WHERE school_id = $9 RETURNING *`,
      [
        data.documentRetentionDays,
        data.auditLogRetentionDays,
        data.dataExportPermission,
        data.requireExportApproval,
        data.allowStudentExport,
        data.allowEmployeeExport,
        data.privacyNoticeEnabled,
        req.user.id,
        req.user.school_id,
      ]
    );
    await recordAudit(client, req, 'privacy', 'UPDATE', data);
    return rows[0];
  });

  return res.json({ privacy: updated });
});

router.post('/settings/export-request', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { exportType } = z
    .object({ exportType: z.enum(['SCHOOL_DATA', 'STUDENT_DATA', 'EMPLOYEE_DATA', 'BACKUP_REQUEST']) })
    .parse(req.body);

  await withTransaction(async (client) => {
    await recordAudit(client, req, 'privacy', 'EXPORT_REQUEST', { exportType });
  });

  return res.json({
    status: 'QUEUED',
    exportType,
    message: `${exportType.replace('_', ' ')} request logged for audit and processing.`,
  });
});

router.put('/settings/workflows', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      admissionApprovalRequired: z.boolean().default(true),
      parentVerificationRequired: z.boolean().default(true),
      studentIdPattern: z.string().trim().min(3).max(60).default('SCH-{YYYY}-{SEQ}'),
      leaveApprovalWorkflow: z.enum(['SINGLE_LEVEL', 'MULTI_LEVEL', 'AUTO_APPROVE_SHORT']).default('SINGLE_LEVEL'),
      leaveDefaultApprover: z.enum(['PRINCIPAL', 'VICE_PRINCIPAL', 'DEPARTMENT_HEAD', 'HR_ADMIN']).default('PRINCIPAL'),
      leaveMultiLevelApproval: z.boolean().default(false),
      emergencyLeaveRules: z.string().trim().max(60).default('NOTIFY_IMMEDIATELY'),
      lateFeeRules: z.string().trim().max(60).default('GRACE_5_DAYS'),
      feeReminderPreference: z.enum(['3_DAYS_BEFORE_DUE', '7_DAYS_BEFORE_DUE', 'ON_DUE_DATE']).default('3_DAYS_BEFORE_DUE'),
      receiptNumberFormat: z.string().trim().min(3).max(60).default('RCPT-{YYYY}-{SEQ}'),
      studentDocumentVerification: z.boolean().default(true),
      employeeDocumentVerification: z.boolean().default(true),
    })
    .parse(req.body);

  const updated = await withTransaction(async (client) => {
    await ensureSettingsInitialized(req.user.school_id, client);
    const { rows } = await client.query(
      `UPDATE school_workflow_settings
       SET admission_approval_required = $1, parent_verification_required = $2,
           student_id_pattern = $3, leave_approval_workflow = $4,
           leave_default_approver = $5, leave_multi_level_approval = $6,
           emergency_leave_rules = $7, late_fee_rules = $8,
           fee_reminder_preference = $9, receipt_number_format = $10,
           student_document_verification = $11, employee_document_verification = $12,
           updated_by = $13, updated_at = NOW()
       WHERE school_id = $14 RETURNING *`,
      [
        data.admissionApprovalRequired,
        data.parentVerificationRequired,
        data.studentIdPattern,
        data.leaveApprovalWorkflow,
        data.leaveDefaultApprover,
        data.leaveMultiLevelApproval,
        data.emergencyLeaveRules,
        data.lateFeeRules,
        data.feeReminderPreference,
        data.receiptNumberFormat,
        data.studentDocumentVerification,
        data.employeeDocumentVerification,
        req.user.id,
        req.user.school_id,
      ]
    );
    await recordAudit(client, req, 'workflows', 'UPDATE', data);
    return rows[0];
  });

  return res.json({ workflows: updated });
});

router.put('/settings/system', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const data = z
    .object({
      defaultDashboardView: z.enum(['OVERVIEW', 'ATTENDANCE_FOCUS', 'FINANCE_FOCUS']).default('OVERVIEW'),
      sidebarBehaviour: z.enum(['EXPANDED', 'COLLAPSED', 'AUTO']).default('EXPANDED'),
      defaultTablePageSize: z.number().int().min(10).max(100).default(25),
      defaultSearchBehaviour: z.enum(['INSTANT', 'ON_SUBMIT']).default('INSTANT'),
      autoRefreshSeconds: z.number().int().min(0).max(300).default(0),
      schoolBrandingDisplay: z.boolean().default(true),
      maintenanceNotificationEnabled: z.boolean().default(true),
    })
    .parse(req.body);

  const updated = await withTransaction(async (client) => {
    await ensureSettingsInitialized(req.user.school_id, client);
    const { rows } = await client.query(
      `UPDATE school_system_preferences
       SET default_dashboard_view = $1, sidebar_behaviour = $2,
           default_table_page_size = $3, default_search_behaviour = $4,
           auto_refresh_seconds = $5, school_branding_display = $6,
           maintenance_notification_enabled = $7, updated_by = $8, updated_at = NOW()
       WHERE school_id = $9 RETURNING *`,
      [
        data.defaultDashboardView,
        data.sidebarBehaviour,
        data.defaultTablePageSize,
        data.defaultSearchBehaviour,
        data.autoRefreshSeconds,
        data.schoolBrandingDisplay,
        data.maintenanceNotificationEnabled,
        req.user.id,
        req.user.school_id,
      ]
    );
    await recordAudit(client, req, 'system', 'UPDATE', data);
    return rows[0];
  });

  return res.json({ system: updated });
});

// ==================== AUDIT HISTORY & RESET ====================

router.get('/settings/audit-history', async (req, res) => {
  await ensureDatabaseReady();
  const { rows } = await query(
    `SELECT id, section, action, changes, changed_by_name, created_at
     FROM school_setting_history
     WHERE school_id = $1
     ORDER BY created_at DESC
     LIMIT 50`,
    [req.user.school_id]
  );
  return res.json({ history: rows });
});

router.post('/settings/reset', requireUserType('SCHOOL_SUPER_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  await ensureDatabaseReady();
  const { section } = z
    .object({
      section: z.enum([
        'general',
        'localization',
        'academic',
        'attendance',
        'notifications',
        'security',
        'privacy',
        'workflows',
        'system',
        'all',
      ]),
    })
    .parse(req.body);

  const tableMap = {
    general: 'school_settings',
    localization: 'school_localization_settings',
    academic: 'school_academic_preferences',
    attendance: 'school_attendance_settings',
    notifications: 'school_notification_settings',
    security: 'school_security_settings',
    privacy: 'school_privacy_settings',
    workflows: 'school_workflow_settings',
    system: 'school_system_preferences',
  };

  await withTransaction(async (client) => {
    const targets = section === 'all' ? Object.values(tableMap) : [tableMap[section]];
    for (const tbl of targets) {
      await client.query(`DELETE FROM ${tbl} WHERE school_id = $1`, [req.user.school_id]);
      await client.query(`INSERT INTO ${tbl} (school_id, updated_by) VALUES ($1, $2)`, [
        req.user.school_id,
        req.user.id,
      ]);
    }
    await recordAudit(client, req, section, 'RESET_TO_DEFAULT', { section });
  });

  return res.json({ reset: true, section });
});

module.exports = router;
