import { prisma } from '../../db/prisma.js';
import { badRequest } from '../../lib/httpError.js';
import { parseCsv, pickRows, toCsv, validateRows } from '../../lib/rosterCsv.js';

// One upload is bounded so a single request can't tie the API up.
export const ROSTER_MAX_ROWS = 20_000;
const CHUNK = 1000;

/**
 * Mark roster entries converted to the Farmer with the same phone, in one
 * statement per chunk (one update per row took minutes for thousands).
 * $executeRaw is not a model call, so it runs inside an RLS transaction.
 */
async function linkContactsToFarmers(phones) {
  for (let i = 0; i < phones.length; i += CHUNK) {
    const chunk = phones.slice(i, i + CHUNK);
    await prisma.$transaction((tx) => tx.$executeRaw`
      UPDATE "FarmerContact" c
      SET "convertedFarmerId" = f."id", "convertedAt" = NOW(), "updatedAt" = NOW()
      FROM "Farmer" f
      WHERE f."phone" = c."phone"
        AND c."convertedFarmerId" IS NULL
        AND c."phone" = ANY(${chunk}::text[])`);
  }
}

/**
 * Admin farmer import (Farmer Management -> Import CSV).
 *
 * Each row needs a name and mobile number. When the row also has every
 * registration-form column (gender, state, district, village, species, pond
 * size, stocking density), the farmer is created with that full profile, the
 * same as finishing onboarding in the app: logging in with OTP then goes
 * straight in. Rows with only name + phone are added to the roster and the
 * farmer fills in the rest in the app.
 *
 * Add-only by design: a number that already has a farmer profile is never
 * changed, and an existing roster entry keeps its name and source. A roster
 * entry (name + phone from an earlier import) is upgraded to a full profile
 * when a later file has its details. The preview (dryRun) writes nothing.
 *
 * @param {{ text: string, source: string, dryRun: boolean }} input
 */
export async function importRoster({ text, source, dryRun }) {
  const rows = parseCsv(text);
  if (rows.length < 2) throw badRequest('The CSV needs a header row and at least one data row.');
  if (rows.length - 1 > ROSTER_MAX_ROWS) {
    throw badRequest(`Too many rows (${rows.length - 1}). Import at most ${ROSTER_MAX_ROWS} at a time.`);
  }
  const picked = pickRows(rows[0], rows.slice(1));
  if (picked.error) throw badRequest('The CSV needs a "Name" column and a "Mobile Number" column. Download the sample file for the format.');

  const { valid, skipped } = validateRows(picked.rows);

  // Which valid numbers are already in the roster / already have a profile?
  const inRoster = new Set();
  const registered = new Set();
  for (let i = 0; i < valid.length; i += CHUNK) {
    const phones = valid.slice(i, i + CHUNK).map((c) => c.phone);
    const contacts = await prisma.farmerContact.findMany({ where: { phone: { in: phones } }, select: { phone: true } });
    for (const r of contacts) inRoster.add(r.phone);
    const farmers = await prisma.farmer.findMany({ where: { phone: { in: phones } }, select: { phone: true } });
    for (const f of farmers) registered.add(f.phone);
  }

  const full = []; // new full profiles (Farmer rows)
  const basic = []; // new roster entries (name + phone)
  const incompleteRows = []; // had some form details, added with name + phone only
  let alreadyInList = 0;
  for (const c of valid) {
    if (registered.has(c.phone)) {
      alreadyInList += 1;
    } else if (c.profile) {
      full.push(c);
    } else if (inRoster.has(c.phone)) {
      alreadyInList += 1;
    } else {
      basic.push(c);
      if (c.profileIssues.length) {
        incompleteRows.push({ row: c.rowNo, reason: `added with name and phone only: ${c.profileIssues.join('; ')}` });
      }
    }
  }

  // Numbers that already have a profile AND a roster entry not yet linked to
  // it (e.g. an earlier import that was cut off): link them now so nobody
  // shows twice in the list. Harmless to repeat.
  const toLink = valid.filter((c) => registered.has(c.phone) && inRoster.has(c.phone)).map((c) => c.phone);

  const summary = {
    dryRun,
    hasProfileColumns: picked.hasProfileColumns,
    totalRows: picked.rows.length,
    valid: valid.length,
    toCreate: full.length + basic.length,
    toCreateFull: full.length,
    toCreateBasic: basic.length,
    upgraded: full.filter((c) => inRoster.has(c.phone)).length,
    alreadyInList,
    incomplete: incompleteRows.length,
    incompleteRows: incompleteRows.slice(0, 100),
    skipped: skipped.length,
    skippedRows: skipped.slice(0, 100),
    created: 0,
  };
  if (dryRun) return summary;
  await linkContactsToFarmers(toLink);

  // Full profiles: create the Farmer, then mark any roster entry for that
  // number converted (the same bookkeeping onboarding in the app does).
  for (let i = 0; i < full.length; i += CHUNK) {
    const batch = full.slice(i, i + CHUNK);
    const { count } = await prisma.farmer.createMany({
      data: batch.map((c) => ({ name: c.name, phone: c.phone, ...c.profile })),
      skipDuplicates: true, // a farmer who registered meanwhile is left as is
    });
    summary.created += count;
    await linkContactsToFarmers(batch.filter((c) => inRoster.has(c.phone)).map((c) => c.phone));
  }

  for (let i = 0; i < basic.length; i += CHUNK) {
    const { count } = await prisma.farmerContact.createMany({
      data: basic.slice(i, i + CHUNK).map((c) => ({ name: c.name, phone: c.phone, source })),
      skipDuplicates: true, // a number added by someone else meanwhile is simply skipped
    });
    summary.created += count;
  }
  return summary;
}

const iso = (d) => (d ? new Date(d).toISOString() : '');

/** Page through a model by id so a big table never loads in one query. */
async function eachChunk(model, args, onRow) {
  let cursor;
  for (;;) {
    const page = await model.findMany({
      ...args,
      take: CHUNK,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      orderBy: { id: 'asc' },
    });
    page.forEach(onRow);
    if (page.length < CHUNK) break;
    cursor = page.at(-1).id;
  }
}

/** CSV export of registered farmers, the pre-registered roster, or both (`all`). */
export async function exportCsv(type) {
  if (type === 'all') {
    // Same people as the Farmers page: every Farmer plus roster rows that
    // have not signed up yet (converted rows are already a Farmer).
    const rows = [];
    await eachChunk(prisma.farmer, {
      select: {
        id: true, name: true, phone: true, gender: true, state: true, district: true, village: true,
        species: true, pondSize: true, stockingDensity: true, createdAt: true,
      },
    }, (f) => rows.push([f.name, f.phone, f.gender, f.state, f.district, f.village, f.species, f.pondSize, f.stockingDensity, iso(f.createdAt)]));
    await eachChunk(prisma.farmerContact, {
      where: { convertedFarmerId: null },
      select: { id: true, name: true, phone: true, createdAt: true },
    }, (c) => rows.push([c.name, c.phone, '', '', '', '', '', '', '', iso(c.createdAt)]));
    return toCsv(
      ['Name', 'Mobile Number', 'Gender', 'State', 'District', 'Village', 'Species', 'Pond Size', 'Stocking Density', 'Registered At'],
      rows,
    );
  }

  if (type === 'contacts') {
    const rows = [];
    let cursor;
    for (;;) {
      const page = await prisma.farmerContact.findMany({
        take: CHUNK,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
        orderBy: { id: 'asc' },
        select: { id: true, name: true, phone: true, source: true, convertedFarmerId: true, convertedAt: true, createdAt: true },
      });
      for (const c of page) rows.push([c.name, c.phone, c.source ?? '', c.convertedFarmerId ? 'yes' : 'no', iso(c.convertedAt), iso(c.createdAt)]);
      if (page.length < CHUNK) break;
      cursor = page.at(-1).id;
    }
    return toCsv(['Name', 'Mobile Number', 'Source', 'Registered', 'Registered At', 'Added At'], rows);
  }

  const rows = [];
  let cursor;
  for (;;) {
    const page = await prisma.farmer.findMany({
      take: CHUNK,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      orderBy: { id: 'asc' },
      select: {
        id: true, name: true, phone: true, gender: true, state: true, district: true, village: true,
        species: true, pondSize: true, stockingDensity: true, blocked: true, createdAt: true,
      },
    });
    for (const f of page) {
      rows.push([f.name, f.phone, f.gender, f.state, f.district, f.village, f.species, f.pondSize, f.stockingDensity, f.blocked ? 'yes' : 'no', iso(f.createdAt)]);
    }
    if (page.length < CHUNK) break;
    cursor = page.at(-1).id;
  }
  return toCsv(
    ['Name', 'Mobile Number', 'Gender', 'State', 'District', 'Village', 'Species', 'Pond Size', 'Stocking Density', 'Blocked', 'Registered At'],
    rows,
  );
}
