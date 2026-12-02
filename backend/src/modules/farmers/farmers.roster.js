import { prisma } from '../../db/prisma.js';
import { badRequest } from '../../lib/httpError.js';
import { parseCsv, pickRows, toCsv, validateRows } from '../../lib/rosterCsv.js';

// One upload is bounded so a single request can't tie the API up.
export const ROSTER_MAX_ROWS = 20_000;
const CHUNK = 1000;

/**
 * Admin roster import (Farmer Management -> Import CSV).
 *
 * Add-only by design: new numbers become pre-registered contacts; numbers
 * already in the roster are left exactly as they are (name, source,
 * conversion), and registered Farmer rows are never touched. A number that
 * already belongs to a registered farmer is added and marked converted, the
 * same way scripts/import-farmer-contacts.js does it.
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

  // Which valid numbers are already in the roster / already registered?
  const existing = new Set();
  const registered = new Map();
  for (let i = 0; i < valid.length; i += CHUNK) {
    const phones = valid.slice(i, i + CHUNK).map((c) => c.phone);
    const inRoster = await prisma.farmerContact.findMany({ where: { phone: { in: phones } }, select: { phone: true } });
    for (const r of inRoster) existing.add(r.phone);
    const farmers = await prisma.farmer.findMany({ where: { phone: { in: phones } }, select: { id: true, phone: true } });
    for (const f of farmers) registered.set(f.phone, f.id);
  }
  const fresh = valid.filter((c) => !existing.has(c.phone));

  const summary = {
    dryRun,
    totalRows: picked.rows.length,
    valid: valid.length,
    toCreate: fresh.length,
    alreadyInRoster: valid.length - fresh.length,
    alreadyRegistered: fresh.filter((c) => registered.has(c.phone)).length,
    skipped: skipped.length,
    skippedRows: skipped.slice(0, 100),
    created: 0,
  };
  if (dryRun || !fresh.length) return summary;

  for (let i = 0; i < fresh.length; i += CHUNK) {
    const { count } = await prisma.farmerContact.createMany({
      data: fresh.slice(i, i + CHUNK).map((c) => ({ name: c.name, phone: c.phone, source })),
      skipDuplicates: true, // a number added by someone else meanwhile is simply skipped
    });
    summary.created += count;
  }
  const now = new Date();
  for (const c of fresh) {
    const farmerId = registered.get(c.phone);
    if (!farmerId) continue;
    await prisma.farmerContact.updateMany({
      where: { phone: c.phone, convertedFarmerId: null },
      data: { convertedFarmerId: farmerId, convertedAt: now },
    });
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
