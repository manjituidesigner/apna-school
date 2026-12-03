import { NextFunction, Request, Response } from 'express';

const db = require('../config/db');

export interface ResolvedTenant {
  schoolId: string;
  schoolCode: string;
  schoolName: string;
}

declare global {
  namespace Express {
    interface Request {
      tenant?: ResolvedTenant;
      user?: any;
    }
  }
}

/**
 * Multi-tenant resolution & isolation guard.
 * Never trusts client-provided schoolId without verifying authenticated membership
 * or resolving from a verified tenant domain/code.
 */
export async function resolveTenant(req: Request, res: Response, next: NextFunction) {
  try {
    if (req.user?.school_id) {
      req.tenant = {
        schoolId: req.user.school_id,
        schoolCode: req.user.school_code,
        schoolName: req.user.school_name,
      };
      return next();
    }

    const headerCode = req.headers['x-tenant-code'];
    const code = typeof headerCode === 'string' ? headerCode.trim() : '';

    if (code) {
      const { rows } = await db.query(
        `SELECT id, code, name, is_active FROM schools WHERE UPPER(code) = UPPER($1) LIMIT 1`,
        [code]
      );
      if (rows.length === 0 || !rows[0].is_active) {
        return res.status(404).json({ message: 'Tenant school not found or inactive' });
      }
      req.tenant = {
        schoolId: rows[0].id,
        schoolCode: rows[0].code,
        schoolName: rows[0].name,
      };
    }

    return next();
  } catch (err) {
    return next(err);
  }
}
