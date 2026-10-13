// Create (or reset) the farmer profile behind REVIEW_LOGIN_PHONE, so app-store
// reviewers land in the app instead of onboarding. Safe to re-run, e.g. after a
// reviewer tests "Delete account".
//
//   npm run review-account
//
import { config } from '../src/config/env.js';
import { prisma } from '../src/db/prisma.js';

const PROFILE = {
  name: 'Play Review',
  gender: 'OTHER',
  state: 'Andhra Pradesh',
  district: 'Nellore',
  village: 'Kavali',
  species: 'Vannamei Shrimp',
  pondSize: 2,
  stockingDensity: 60000,
  blocked: false,
};

async function main() {
  const { enabled, phone } = config.reviewLogin;
  if (!enabled) {
    console.error('Set REVIEW_LOGIN_PHONE and REVIEW_LOGIN_OTP in backend/.env first.');
    process.exit(1);
  }

  const farmer = await prisma.farmer.upsert({
    where: { phone },
    // Opted out so WhatsApp broadcasts never message the review number.
    update: { ...PROFILE, whatsappOptOutAt: new Date() },
    create: { ...PROFILE, phone, whatsappOptOutAt: new Date() },
  });
  console.log(`✔ review account ready: ${farmer.phone} (${farmer.name})`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
