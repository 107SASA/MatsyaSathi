// Import the pre-existing farmer roster (name + phone) into FarmerContact.
//
//   node scripts/import-farmer-contacts.js <file> [--sheet "Clean Data"] [--source "..."] [--dry-run]
//
// Accepts .xlsx/.xls (default sheet: "Clean Data") or .csv. Expected columns,
// matched case/spacing-insensitively:
//     Name  |  Mobile Number
//
// These rows are NOT Farmer rows. Everyone imported here still registers
// normally: OTP, then the full onboarding form — their name is just pre-filled
// from this table, and the row is stamped convertedFarmerId once they finish.
// It is a roster, never an allow-list: an unknown number registers just fine.
//
// Idempotent: matched on `phone`, so re-running updates names instead of
// duplicating. Rows already converted keep their conversion.
//
// Reading .xlsx needs the `xlsx` package, which is a devDependency (npm's
// build of it carries unfixable advisories, so it must not ship to prod). On a
// production box either run with a .csv export, or `npm i` including dev deps.
import fs from 'node:fs';
import path from 'node:path';

import { prisma } from '../src/db/prisma.js';

const NAME_KEYS = ['name', 'farmername', 'fullname'];
const PHONE_KEYS = ['mobilenumber', 'mobile', 'phone', 'phonenumber', 'contact', 'contactnumber'];

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** The app sends "+91" + 10 digits and looks farmers up by exact match. */
function normalisePhone(raw) {
  // Excel often turns a phone column into a number: 9876543210 or 9.87654e9.
  let cleaned = String(raw ?? '').trim();
  if (/e\+?\d+$/i.test(cleaned)) cleaned = Number(cleaned).toFixed(0);
  cleaned = cleaned.replace(/[\s\-()]/g, '');
  const digits = cleaned.replace(/^\+/, '');
  if (!/^\d+$/.test(digits)) return null;
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `+91${digits.slice(1)}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  if (!/^[1-9]\d{7,14}$/.test(digits)) return null;
  return `+${digits}`;
}

/** Minimal RFC4180-ish parser: quoted fields, embedded commas/quotes. */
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
        } else quoted = false;
      } else field += c;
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
    } else if (c !== '\r') field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => String(v).trim() !== ''));
}

/** -> [{ name, phone, rowNo }] straight from the sheet, unvalidated. */
async function readRows(file, sheetName) {
  const ext = path.extname(file).toLowerCase();

  if (ext === '.csv') {
    const rows = parseCsv(fs.readFileSync(file, 'utf8'));
    if (rows.length < 2) return { error: 'CSV needs a header row and at least one data row.' };
    return pick(rows[0], rows.slice(1));
  }

  let XLSX;
  try {
    XLSX = (await import('xlsx')).default ?? (await import('xlsx'));
  } catch {
    return {
      error:
        'Reading .xlsx needs the `xlsx` devDependency. Run `npm install` (including dev\n' +
        '  dependencies) in backend/, or re-export the sheet as .csv and pass that instead.',
    };
  }

  const book = XLSX.readFile(file);
  const wanted = sheetName ?? 'Clean Data';
  const sheet =
    book.Sheets[wanted] ??
    book.Sheets[book.SheetNames.find((n) => norm(n) === norm(wanted)) ?? ''];
  if (!sheet) {
    return {
      error: `Sheet "${wanted}" not found. Sheets in this file: ${book.SheetNames.join(', ')}`,
    };
  }

  const grid = XLSX.utils.sheet_to_json(sheet, { header: 1, blankrows: false, raw: true });
  if (grid.length < 2) return { error: `Sheet "${wanted}" has no data rows.` };
  return pick(grid[0], grid.slice(1));
}

function pick(header, body) {
  const keys = header.map(norm);
  const nameAt = keys.findIndex((k) => NAME_KEYS.includes(k));
  const phoneAt = keys.findIndex((k) => PHONE_KEYS.includes(k));

  if (nameAt === -1 || phoneAt === -1) {
    return {
      error:
        `Could not find the required columns. Found: ${header.join(' | ')}\n` +
        '  Expected a "Name" column and a "Mobile Number" column.',
    };
  }
  return {
    rows: body.map((cells, i) => ({
      name: String(cells[nameAt] ?? '').trim(),
      phone: cells[phoneAt],
      rowNo: i + 2,
    })),
  };
}

async function main() {
  const argv = process.argv.slice(2);
  const file = argv.find((a) => !a.startsWith('--'));
  const dryRun = argv.includes('--dry-run');
  const flag = (name) => {
    const i = argv.indexOf(`--${name}`);
    return i === -1 ? undefined : argv[i + 1];
  };

  if (!file) {
    console.error(
      'Usage: node scripts/import-farmer-contacts.js <file.xlsx|file.csv> \\\n' +
        '         [--sheet "Clean Data"] [--source "batch label"] [--dry-run]',
    );
    process.exit(1);
  }
  if (!fs.existsSync(file)) {
    console.error(`File not found: ${file}`);
    process.exit(1);
  }

  const read = await readRows(file, flag('sheet'));
  if (read.error) {
    console.error(`\n${read.error}\n`);
    process.exit(1);
  }

  const valid = [];
  const skipped = [];
  const seen = new Map();

  for (const { name, phone, rowNo } of read.rows) {
    if (!name && !phone) continue; // trailing blank row
    const e164 = normalisePhone(phone);
    if (!name) {
      skipped.push(`row ${rowNo}: missing name`);
      continue;
    }
    if (!e164) {
      skipped.push(`row ${rowNo}: "${phone}" is not a usable mobile number`);
      continue;
    }
    if (seen.has(e164)) {
      skipped.push(`row ${rowNo}: duplicate of row ${seen.get(e164)} (${e164})`);
      continue;
    }
    seen.set(e164, rowNo);
    valid.push({ name, phone: e164 });
  }

  console.log(`Read ${read.rows.length} row(s): ${valid.length} valid, ${skipped.length} skipped.`);
  if (skipped.length) {
    console.log('\nSkipped:');
    for (const s of skipped.slice(0, 50)) console.log(`  - ${s}`);
    if (skipped.length > 50) console.log(`  … and ${skipped.length - 50} more`);
  }
  if (!valid.length) {
    console.error('\nNothing to import.');
    process.exit(1);
  }

  if (dryRun) {
    console.log('\nFirst 10 that would be imported:');
    for (const c of valid.slice(0, 10)) console.log(`  ${c.phone}  ${c.name}`);
    console.log('\nDry run — nothing written.');
    return;
  }

  const source = flag('source') ?? path.basename(file);
  let created = 0;
  let updated = 0;
  let alreadyRegistered = 0;

  for (const c of valid) {
    const existing = await prisma.farmerContact.findUnique({
      where: { phone: c.phone },
      select: { id: true },
    });
    await prisma.farmerContact.upsert({
      where: { phone: c.phone },
      create: { ...c, source },
      // Don't touch conversion columns on re-import.
      update: { name: c.name, source },
    });
    if (existing) updated += 1;
    else created += 1;

    const farmer = await prisma.farmer.findUnique({
      where: { phone: c.phone },
      select: { id: true },
    });
    if (farmer) {
      alreadyRegistered += 1;
      await prisma.farmerContact.updateMany({
        where: { phone: c.phone, convertedFarmerId: null },
        data: { convertedFarmerId: farmer.id, convertedAt: new Date() },
      });
    }
  }

  console.log(`\nDone — ${created} created, ${updated} updated.`);
  if (alreadyRegistered) {
    console.log(
      `${alreadyRegistered} of them had already registered; marked as converted.`,
    );
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
