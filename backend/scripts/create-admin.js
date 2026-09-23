// Create (or update) an AdminUser. Handy for local testing.
//
//   node scripts/create-admin.js <userId> <password> [SUPER_ADMIN|SUPPORT_STAFF]
//
import bcrypt from 'bcrypt';

import { prisma } from '../src/db/prisma.js';

const SALT_ROUNDS = 12;
const USER_ID_RE = /^[a-z][a-z0-9._-]{2,39}$/;

async function main() {
  const [rawId, password, roleArg] = process.argv.slice(2);
  if (!rawId || !password) {
    console.error(
      'Usage: node scripts/create-admin.js <userId> <password> [SUPER_ADMIN|SUPPORT_STAFF]',
    );
    process.exit(1);
  }
  const userId = String(rawId).trim().toLowerCase();
  if (!USER_ID_RE.test(userId)) {
    console.error(
      'userId must start with a letter and be 3–40 characters (letters, numbers, . _ -).',
    );
    process.exit(1);
  }
  const role = roleArg === 'SUPPORT_STAFF' ? 'SUPPORT_STAFF' : 'SUPER_ADMIN';
  if (password.length < 8) {
    console.error('Refusing to set a password shorter than 8 characters.');
    process.exit(1);
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  const admin = await prisma.adminUser.upsert({
    where: { userId },
    update: { passwordHash, role },
    create: { userId, passwordHash, role },
  });

  console.log(`✔ admin ready: ${admin.userId} (${admin.role})`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
