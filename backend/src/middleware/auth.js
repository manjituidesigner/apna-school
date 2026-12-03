const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { query } = require('../config/db');

async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Authentication token required' });
  }

  const token = authHeader.slice(7);
  try {
    const payload = jwt.verify(token, env.jwtSecret);
    const { rows } = await query(
      `SELECT u.id, u.school_id, u.role_id, u.user_type, u.full_name, u.email, u.phone, u.is_active,
              r.name AS role_name, r.slug AS role_slug, r.permissions,
              s.name AS school_name, s.code AS school_code, s.is_active AS school_is_active,
              s.theme_config AS school_theme
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN schools s ON s.id = u.school_id
       WHERE u.id = $1`,
      [payload.sub]
    );

    if (rows.length === 0 || !rows[0].is_active) {
      return res.status(401).json({ message: 'User account is inactive or not found' });
    }

    const user = rows[0];
    if (user.school_id && user.school_is_active === false) {
      return res.status(403).json({ message: 'School account is currently suspended' });
    }

    req.user = user;
    return next();
  } catch (err) {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
}

function requireUserType(...allowedTypes) {
  return (req, res, next) => {
    if (!req.user || !allowedTypes.includes(req.user.user_type)) {
      return res.status(403).json({ message: 'Access denied for your user type' });
    }
    return next();
  };
}

function requirePermission(permission) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    if (req.user.user_type === 'SUPER_ADMIN' || req.user.user_type === 'SCHOOL_SUPER_ADMIN') {
      return next();
    }
    const perms = Array.isArray(req.user.permissions) ? req.user.permissions : [];
    if (perms.includes('*') || perms.includes(permission)) {
      return next();
    }
    return res.status(403).json({ message: `Missing required permission: ${permission}` });
  };
}

module.exports = {
  authenticate,
  requireUserType,
  requirePermission,
};
