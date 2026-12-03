import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash('Admin@123', 10);

  await prisma.platformUser.upsert({
    where: { email: 'superadmin@apnaschool.com' },
    update: {},
    create: {
      fullName: 'Platform Super Admin',
      email: 'superadmin@apnaschool.com',
      phone: '9999999999',
      passwordHash,
    },
  });

  const coreModules = [
    { key: 'students', name: 'Student Management', isCore: true },
    { key: 'attendance', name: 'Attendance Management', isCore: true },
    { key: 'academics', name: 'Academics & Homework', isCore: true },
    { key: 'fees', name: 'Fees & Accounts', isCore: false },
    { key: 'library', name: 'Library Management', isCore: false },
  ];

  for (const mod of coreModules) {
    await prisma.module.upsert({
      where: { key: mod.key },
      update: { name: mod.name, isCore: mod.isCore },
      create: mod,
    });
  }

  console.log('Prisma foundation seed completed.');
}

main()
  .catch((err) => {
    console.error('Prisma seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
