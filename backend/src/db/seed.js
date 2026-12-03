const bcrypt = require('bcryptjs');
const { withTransaction, pool } = require('../config/db');
const { SYSTEM_ROLE_SLUGS, AVAILABLE_PERMISSIONS } = require('../constants/permissions');

async function seed() {
  await withTransaction(async (client) => {
    // 1. Seed global system roles
    const systemRoles = [
      {
        name: 'Super Admin',
        slug: SYSTEM_ROLE_SLUGS.SUPER_ADMIN,
        description: 'Platform owner with full access across all schools',
        permissions: ['*'],
      },
      {
        name: 'School Super Admin',
        slug: SYSTEM_ROLE_SLUGS.SCHOOL_SUPER_ADMIN,
        description: 'School owner/principal with full control over their school',
        permissions: ['*'],
      },
      {
        name: 'Parent',
        slug: SYSTEM_ROLE_SLUGS.PARENT,
        description: 'Parent account to view student attendance, homework, and fees',
        permissions: ['students:read', 'fees:read'],
      },
      {
        name: 'Student',
        slug: SYSTEM_ROLE_SLUGS.STUDENT,
        description: 'Student portal for homework, timetable, attendance, and results',
        permissions: ['students:read'],
      },
    ];

    const roleIds = {};
    for (const role of systemRoles) {
      const existing = await client.query(
        `SELECT id FROM roles WHERE school_id IS NULL AND slug = $1`,
        [role.slug]
      );
      if (existing.rows.length > 0) {
        roleIds[role.slug] = existing.rows[0].id;
      } else {
        const inserted = await client.query(
          `INSERT INTO roles (school_id, name, slug, description, is_system, permissions)
           VALUES (NULL, $1, $2, $3, TRUE, $4::jsonb)
           RETURNING id`,
          [role.name, role.slug, role.description, JSON.stringify(role.permissions)]
        );
        roleIds[role.slug] = inserted.rows[0].id;
      }
    }

    // 2. Seed Platform Super Admin
    const superAdminPass = await bcrypt.hash('Admin@123', 10);
    await client.query(
      `INSERT INTO users (school_id, role_id, user_type, full_name, email, phone, password_hash)
       VALUES (NULL, $1, 'SUPER_ADMIN', 'Platform Super Admin', 'superadmin@apnaschool.com', '9999999999', $2)
       ON CONFLICT (email) DO NOTHING`,
      [roleIds[SYSTEM_ROLE_SLUGS.SUPER_ADMIN], superAdminPass]
    );

    // 3. Seed Demo School
    let schoolRes = await client.query(`SELECT id FROM schools WHERE code = 'DEMO01'`);
    let schoolId;
    if (schoolRes.rows.length > 0) {
      schoolId = schoolRes.rows[0].id;
    } else {
      const insertedSchool = await client.query(
        `INSERT INTO schools (name, code, email, phone, address)
         VALUES ('Apna Demo Public School', 'DEMO01', 'info@apnademoschool.com', '9876543210', 'New Delhi, India')
         RETURNING id`
      );
      schoolId = insertedSchool.rows[0].id;
    }

    // 4. Seed School Super Admin for Demo School
    const schoolAdminPass = await bcrypt.hash('School@123', 10);
    await client.query(
      `INSERT INTO users (school_id, role_id, user_type, full_name, email, phone, password_hash)
       VALUES ($1, $2, 'SCHOOL_SUPER_ADMIN', 'Demo Principal', 'principal@demo.com', '9876543210', $3)
       ON CONFLICT (email) DO NOTHING`,
      [schoolId, roleIds[SYSTEM_ROLE_SLUGS.SCHOOL_SUPER_ADMIN], schoolAdminPass]
    );

    // 5. Seed example custom roles for Demo School (Admin, Teacher, Library)
    const customRoles = [
      {
        name: 'Admin',
        slug: 'admin',
        description: 'School office administrator',
        permissions: AVAILABLE_PERMISSIONS.map((p) => p.key),
      },
      {
        name: 'Teacher',
        slug: 'teacher',
        description: 'Class & subject teacher',
        permissions: ['students:read', 'attendance:mark', 'homework:manage'],
      },
      {
        name: 'Library',
        slug: 'library',
        description: 'School librarian',
        permissions: ['students:read', 'library:manage'],
      },
    ];

    const customRoleIds = {};
    for (const cr of customRoles) {
      const existing = await client.query(
        `SELECT id FROM roles WHERE school_id = $1 AND slug = $2`,
        [schoolId, cr.slug]
      );
      if (existing.rows.length > 0) {
        customRoleIds[cr.slug] = existing.rows[0].id;
      } else {
        const inserted = await client.query(
          `INSERT INTO roles (school_id, name, slug, description, is_system, permissions)
           VALUES ($1, $2, $3, $4, FALSE, $5::jsonb)
           RETURNING id`,
          [schoolId, cr.name, cr.slug, cr.description, JSON.stringify(cr.permissions)]
        );
        customRoleIds[cr.slug] = inserted.rows[0].id;
      }
    }

    // 6. Seed Demo Teacher & Demo Parent
    const demoPass = await bcrypt.hash('Demo@123', 10);
    await client.query(
      `INSERT INTO users (school_id, role_id, user_type, full_name, email, phone, password_hash)
       VALUES ($1, $2, 'STAFF', 'Rahul Sharma (Teacher)', 'teacher@demo.com', '9876500001', $3)
       ON CONFLICT (email) DO NOTHING`,
      [schoolId, customRoleIds.teacher, demoPass]
    );

    await client.query(
      `INSERT INTO users (school_id, role_id, user_type, full_name, email, phone, password_hash)
       VALUES ($1, $2, 'PARENT', 'Priya Verma (Parent)', 'parent@demo.com', '9876500002', $3)
       ON CONFLICT (email) DO NOTHING`,
      [schoolId, roleIds[SYSTEM_ROLE_SLUGS.PARENT], demoPass]
    );

    await client.query(
      `INSERT INTO users (school_id, role_id, user_type, full_name, email, phone, password_hash)
       VALUES ($1, $2, 'STUDENT', 'Aarav Verma (Student)', 'student@demo.com', '9876500003', $3)
       ON CONFLICT (email) DO NOTHING`,
      [schoolId, roleIds[SYSTEM_ROLE_SLUGS.STUDENT], demoPass]
    );
  });

  console.log('Seed completed successfully.');
}

if (require.main === module) {
  seed()
    .then(async () => {
      await pool.end();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await pool.end();
      process.exit(1);
    });
}

module.exports = seed;
