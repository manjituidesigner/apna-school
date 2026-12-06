const crypto = require('crypto');

const ALLOWED_STATUS_TRANSITIONS = {
  DRAFT: ['SUBMITTED', 'WITHDRAWN'],
  SUBMITTED: ['UNDER_REVIEW', 'DOCUMENTS_PENDING', 'SHORTLISTED', 'WAITLISTED', 'APPROVED', 'REJECTED', 'WITHDRAWN'],
  UNDER_REVIEW: ['DOCUMENTS_PENDING', 'SHORTLISTED', 'WAITLISTED', 'APPROVED', 'REJECTED', 'WITHDRAWN'],
  DOCUMENTS_PENDING: ['UNDER_REVIEW', 'SHORTLISTED', 'WAITLISTED', 'APPROVED', 'REJECTED', 'WITHDRAWN'],
  SHORTLISTED: ['WAITLISTED', 'APPROVED', 'REJECTED', 'WITHDRAWN'],
  WAITLISTED: ['SHORTLISTED', 'APPROVED', 'REJECTED', 'WITHDRAWN'],
  APPROVED: ['ENROLLED', 'WITHDRAWN', 'REJECTED'],
  REJECTED: [],
  WITHDRAWN: [],
  ENROLLED: [],
};

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'pdf']);
const MAX_DOCUMENT_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

function validateStatusTransition(fromStatus, toStatus) {
  const allowed = ALLOWED_STATUS_TRANSITIONS[fromStatus] || [];
  return allowed.includes(toStatus);
}

function validateDocumentFile({ fileName, mimeType, fileSize }) {
  if (fileName) {
    const ext = String(fileName).split('.').pop()?.toLowerCase();
    if (!ext || !ALLOWED_EXTENSIONS.has(ext)) {
      return `Unsupported file extension ".${ext || ''}". Allowed: jpg, jpeg, png, webp, pdf`;
    }
  }
  if (mimeType && !ALLOWED_MIME_TYPES.has(String(mimeType).toLowerCase())) {
    return `Unsupported MIME type "${mimeType}". Allowed: JPEG, PNG, WEBP, PDF`;
  }
  if (typeof fileSize === 'number' && fileSize > MAX_DOCUMENT_SIZE_BYTES) {
    return `File size exceeds maximum limit of 5 MB`;
  }
  return null;
}

async function generateApplicationNumber(client, schoolId, schoolCode = 'APS') {
  const year = new Date().getFullYear();
  const res = await client.query(
    `INSERT INTO admission_sequences (school_id, year_num, last_seq)
     VALUES ($1, $2, 1)
     ON CONFLICT (school_id, year_num)
     DO UPDATE SET last_seq = admission_sequences.last_seq + 1
     RETURNING last_seq`,
    [schoolId, year]
  );
  const seq = String(res.rows[0].last_seq).padStart(6, '0');
  const prefix = String(schoolCode || 'APS')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 6) || 'APS';
  return `${prefix}-${year}-${seq}`;
}

function generateTrackingToken() {
  return crypto.randomBytes(16).toString('hex');
}

async function checkClassCapacity(client, schoolId, campaignId, academicSessionId, classId) {
  // Lock campaign class row if configured to prevent concurrent overbooking
  const ccRes = await client.query(
    `SELECT cc.seat_limit, c.name AS class_name, c.capacity AS class_capacity
     FROM classes c
     LEFT JOIN admission_campaign_classes cc
       ON cc.class_id = c.id AND cc.campaign_id = $1
     WHERE c.id = $2 AND c.school_id = $3
     FOR UPDATE OF c`,
    [campaignId, classId, schoolId]
  );

  if (ccRes.rows.length === 0) {
    return { exists: false, totalSeats: 0, enrolled: 0, approvedReserved: 0, available: 0 };
  }

  const row = ccRes.rows[0];
  const totalSeats = Number(row.seat_limit ?? row.class_capacity ?? 40);

  const [enrolledRes, approvedRes] = await Promise.all([
    client.query(
      `SELECT COUNT(*)::int AS cnt FROM student_enrollments
       WHERE school_id = $1 AND academic_session_id = $2 AND class_id = $3 AND status = 'ENROLLED'`,
      [schoolId, academicSessionId, classId]
    ),
    client.query(
      `SELECT COUNT(*)::int AS cnt FROM admission_applications
       WHERE school_id = $1 AND academic_session_id = $2 AND applying_class_id = $3 AND status = 'APPROVED'`,
      [schoolId, academicSessionId, classId]
    ),
  ]);

  const enrolled = enrolledRes.rows[0]?.cnt ?? 0;
  const approvedReserved = approvedRes.rows[0]?.cnt ?? 0;
  const available = Math.max(0, totalSeats - enrolled - approvedReserved);

  return {
    exists: true,
    className: row.class_name,
    totalSeats,
    enrolled,
    approvedReserved,
    available,
  };
}

module.exports = {
  ALLOWED_STATUS_TRANSITIONS,
  validateStatusTransition,
  validateDocumentFile,
  generateApplicationNumber,
  generateTrackingToken,
  checkClassCapacity,
};
