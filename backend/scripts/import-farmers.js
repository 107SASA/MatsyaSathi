// Bulk-import / pre-seed farmers from a CSV file. Idempotent: rows are matched
// on `phone` (the unique key the OTP login looks farmers up by), so re-running
// updates instead of duplicating.
//
//   node scripts/import-farmers.js <path-to.csv> [--dry-run]
//
// Required CSV headers:
//   name, gender, phone, state, district, village, species, pondSize, stockingDensity
// Optional headers:
//   photoUrl, blocked
//
// Notes on the columns you do NOT put in the CSV:
//   id         - Prisma generates a cuid(); the DB column has no default.
//   createdAt  - defaults to CURRENT_TIMESTAMP.
//   updatedAt  - Prisma sets it; the DB column has NO default, which is why a
//                raw `\copy` into this table fails.
//
// RLS: "Farmer" has FORCE ROW LEVEL SECURITY, so plain psql INSERT/COPY is
// filtered out. This script goes through src/db/prisma.js, which falls back to
// role SERVICE for CLI scripts (see src/db/rlsContext.js) and is allowed.
import fs from 'node:fs';

import { prisma } from '../src/db/prisma.js';

const REQUIRED = [
  'name',
  'gender',
  'phone',
  'state',
  'district',
  'village',
  'species',
  'pondSize',
  'stockingDensity',
];
const GENDERS = new Set(['MALE', 'FEMALE', 'OTHER']);

/** Minimal RFC4180-ish parser: handles quoted fields, embedded commas/quotes. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += c;
      }
      continue;
    }
    if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (c !== '\r') {
      field += c;
    }
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v.trim() !== ''));
}

/** The app sends "+91" + 10 digits and login does an exact match on it. */
function normalisePhone(raw) {
  const cleaned = String(raw).trim().replace(/[\s-]/g, '');
  const digits = cleaned.replace(/^\+/, '');
  if (!/^\d+$/.test(digits)) return null;
  // 10-digit Indian numbers get the country code the app uses.
  if (digits.length === 10) return `+91${digits}`;
  if (!/^[1-9]\d{7,14}$/.test(digits)) return null;
  return `+${digits}`;
}

function parseRow(header, cells, lineNo) {
  const raw = Object.fromEntries(header.map((h, i) => [h, (cells[i] ?? '').trim()]));
  const errors = [];

  for (const key of REQUIRED) {
    if (!raw[key]) errors.push(`${key} is required`);
  }

  const gender = raw.gender?.toUpperCase();
  if (raw.gender && !GENDERS.has(gender)) {
    errors.push(`gender must be MALE, FEMALE or OTHER (got "${raw.gender}")`);
  }

  const phone = raw.phone ? normalisePhone(raw.phone) : null;
  if (raw.phone && !phone) errors.push(`phone "${raw.phone}" is not a valid number`);

  const pondSize = Number(raw.pondSize);
  if (raw.pondSize && !(Number.isFinite(pondSize) && pondSize > 0)) {
    errors.push(`pondSize must be a positive number (acres), got "${raw.pondSize}"`);
  }

  const stockingDensity = Number(raw.stockingDensity);
  if (raw.stockingDensity && !(Number.isFinite(stockingDensity) && stockingDensity > 0)) {
    errors.push(`stockingDensity must be a positive number, got "${raw.stockingDensity}"`);
  }

  if (errors.length) return { errors: errors.map((e) => `line ${lineNo}: ${e}`) };

  return {
    data: {
      name: raw.name,
      gender,
      phone,
      state: raw.state,
      district: raw.district,
      village: raw.village,
      species: raw.species,
      pondSize,
      stockingDensity,
      photoUrl: raw.photoUrl || null,
      blocked: /^(true|yes|1)$/i.test(raw.blocked || ''),
    },
  };
}

async function main() {
  const [file, ...flags] = process.argv.slice(2);
  const dryRun = flags.includes('--dry-run');

  if (!file) {
    console.error('Usage: node scripts/import-farmers.js <path-to.csv> [--dry-run]');
    process.exit(1);
  }

  const rows = parseCsv(fs.readFileSync(file, 'utf8'));
  if (rows.length < 2) {
    console.error('CSV needs a header row and at least one data row.');
    process.exit(1);
  }

  const header = rows[0].map((h) => h.trim());
  const missing = REQUIRED.filter((k) => !header.includes(k));
  if (missing.length) {
    console.error(`CSV is missing required column(s): ${missing.join(', ')}`);
    process.exit(1);
  }

  const parsed = [];
  const errors = [];
  const seen = new Set();

  rows.slice(1).forEach((cells, i) => {
    const result = parseRow(header, cells, i + 2);
    if (result.errors) {
      errors.push(...result.errors);
      return;
    }
    if (seen.has(result.data.phone)) {
      errors.push(`line ${i + 2}: duplicate phone ${result.data.phone} in this file`);
      return;
    }
    seen.add(result.data.phone);
    parsed.push(result.data);
  });

  if (errors.length) {
    console.error(`\n${errors.length} row(s) rejected — nothing was written:\n`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }

  console.log(`${parsed.length} valid row(s).`);
  if (dryRun) {
    for (const f of parsed) console.log(`  would upsert ${f.phone}  ${f.name}`);
    console.log('\nDry run — nothing written.');
    return;
  }

  let created = 0;
  let updated = 0;
  for (const data of parsed) {
    const existing = await prisma.farmer.findUnique({
      where: { phone: data.phone },
      select: { id: true },
    });
    await prisma.farmer.upsert({
      where: { phone: data.phone },
      create: data,
      update: data,
    });
    if (existing) updated += 1;
    else created += 1;
  }

  console.log(`Done — ${created} created, ${updated} updated.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
