// Prisma seed — local logins only. Idempotent and safe to re-run.
//
// Always upserts:
//   1 SUPER_ADMIN  admin / Admin@12345 (password only set when the admin is
//                  new; SEED_RESET_ADMIN_PASSWORD=1 resets an existing one)
//   1 farmer       +919000000001 (Rajesh Kumar) — OTP via backend console
//
// Refuses to run with NODE_ENV=production unless SEED_ALLOW_PRODUCTION=1.
//
// Override with:
//   SEED_SUPER_ADMIN_USER_ID, SEED_SUPER_ADMIN_PASSWORD
//   SEED_FARMER_PHONE
//
// Also removes the old bulk demo rows (extra farmers, staff admin, doctors,
// tutorials, notifications, seed enquiries, unused seed categories) so a
// previously seeded database matches this slim set.
import bcrypt from 'bcrypt';

import { prisma } from '../src/db/prisma.js';

const SALT_ROUNDS = 12;

const SUPER_ADMIN = {
  userId: (process.env.SEED_SUPER_ADMIN_USER_ID ?? 'admin').toLowerCase(),
  password: process.env.SEED_SUPER_ADMIN_PASSWORD ?? 'Admin@12345',
  role: 'SUPER_ADMIN',
  name: 'Platform Admin',
};

const KEEPER_FARMER = {
  name: 'Rajesh Kumar',
  gender: 'MALE',
  phone: process.env.SEED_FARMER_PHONE ?? '+919000000001',
  state: 'Andhra Pradesh',
  district: 'Bhimavaram',
  village: 'Kalla',
  species: 'Shrimp (L. vannamei)',
  pondSize: 2.5,
  stockingDensity: 40,
  blocked: false,
};

const LEGACY_STAFF_EMAIL =
  process.env.SEED_SUPPORT_STAFF_EMAIL ?? 'staff@matsyasathi.test';

const LEGACY_FARMER_PHONES = [
  '+919000000002',
  '+919000000003',
  '+919000000004',
  '+919000000005',
];

const LEGACY_DOCTOR_REGS = [
  'VCI-2023-445',
  'VCI-2021-112',
  'VCI-2019-890',
  'VCI-2020-233',
  'VCI-2018-051',
  'VCI-2022-778',
  'VCI-2017-019',
  'VCI-2024-301',
];

const LEGACY_TUTORIAL_TITLES = [
  'Pond Preparation & Water Quality Management',
  'Advanced Shrimp Feeding Strategies',
  'Disease Identification & Prevention in Tilapia',
  'Aquaculture Best Practices 2024 (Handbook)',
  'Monthly Feed Consumption Log Template',
  'Early Signs of White Spot Syndrome Virus',
];

const LEGACY_NOTIFICATION_TITLES = [
  'Heavy Rain Warning',
  'New Disease Protocol Update',
  'Scheduled Maintenance',
  'Andhra Pradesh: Vibrio Advisory',
  'Subsidy Scheme Deadline (draft)',
];

const LEGACY_CATEGORY_SLUGS = [
  'shrimp-diseases',
  'fish-diseases',
  'water-quality',
  'feed-management',
  'hatchery',
  'general-consultation',
];

async function pruneLegacyDemo() {
  const extraFarmers = await prisma.farmer.findMany({
    where: { phone: { in: LEGACY_FARMER_PHONES } },
    select: { id: true },
  });
  if (extraFarmers.length) {
    await prisma.farmer.deleteMany({
      where: { id: { in: extraFarmers.map((f) => f.id) } },
    });
  }

  const seedDoctors = await prisma.doctor.findMany({
    where: { registrationNumber: { in: LEGACY_DOCTOR_REGS } },
    select: { id: true },
  });
  if (seedDoctors.length) {
    await prisma.doctor.deleteMany({
      where: { id: { in: seedDoctors.map((d) => d.id) } },
    });
  }

  await prisma.tutorial.deleteMany({
    where: { title: { in: LEGACY_TUTORIAL_TITLES } },
  });

  await prisma.notification.deleteMany({
    where: { title: { in: LEGACY_NOTIFICATION_TITLES } },
  });

  const leftoverCategories = await prisma.category.findMany({
    where: { slug: { in: LEGACY_CATEGORY_SLUGS } },
    select: {
      id: true,
      slug: true,
      _count: { select: { doctors: true, enquiries: true, tutorials: true } },
    },
  });
  const unusedIds = leftoverCategories
    .filter(
      (c) =>
        c._count.doctors === 0 &&
        c._count.enquiries === 0 &&
        c._count.tutorials === 0,
    )
    .map((c) => c.id);
  if (unusedIds.length) {
    await prisma.category.deleteMany({ where: { id: { in: unusedIds } } });
  }

  await prisma.adminUser.deleteMany({
    where: { email: LEGACY_STAFF_EMAIL.toLowerCase() },
  });

  console.log('✔ removed legacy demo rows (extra farmers, staff admin, catalogue)');
}

async function seedKeeperAccounts() {
  const userId = SUPER_ADMIN.userId;
  const passwordHash = await bcrypt.hash(SUPER_ADMIN.password, SALT_ROUNDS);
  // Never silently reset an existing admin's password to the default; opt in
  // with SEED_RESET_ADMIN_PASSWORD=1 when that is really wanted (local dev).
  const resetPassword = process.env.SEED_RESET_ADMIN_PASSWORD === '1';
  const existed = Boolean(await prisma.adminUser.findUnique({ where: { userId }, select: { id: true } }));
  const admin = await prisma.adminUser.upsert({
    where: { userId },
    update: { ...(resetPassword ? { passwordHash } : {}), role: SUPER_ADMIN.role, name: SUPER_ADMIN.name, permissions: [] },
    create: { userId, passwordHash, role: SUPER_ADMIN.role, name: SUPER_ADMIN.name, permissions: [] },
  });
  const pwNote = existed && !resetPassword ? 'existing password kept' : `password: ${SUPER_ADMIN.password}`;
  console.log(`✔ ${admin.role.padEnd(13)} ${admin.userId}  (${pwNote})`);

  const alertCount = await prisma.adminAlert.count();
  if (alertCount === 0) {
    await prisma.adminAlert.create({
      data: {
        type: 'SYSTEM',
        title: 'Admin inbox is live',
        body: 'You will be notified here about new farmers, consultations, learning uploads, reported issues, and system alerts.',
        linkPath: '/alerts',
      },
    });
  }

  const farmer = await prisma.farmer.upsert({
    where: { phone: KEEPER_FARMER.phone },
    update: KEEPER_FARMER,
    create: KEEPER_FARMER,
  });
  console.log(`✔ farmer        ${farmer.name}  ${farmer.phone}  (OTP from backend console)`);
}

async function main() {
  // Demo seed: it deletes legacy demo rows and creates default logins, so it
  // must never touch a real database by accident (`prisma migrate dev/reset`
  // run it automatically).
  if (process.env.NODE_ENV === 'production' && process.env.SEED_ALLOW_PRODUCTION !== '1') {
    console.error('✖ Refusing to seed: NODE_ENV=production. Set SEED_ALLOW_PRODUCTION=1 only if you really mean it.');
    process.exitCode = 1;
    return;
  }
  await pruneLegacyDemo();
  await seedKeeperAccounts();
  console.log('\nSeed complete. Local logins only — add doctors, lessons, and the rest from admin.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
