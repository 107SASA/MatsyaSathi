// Farmer roster CSV helpers, shared by the admin import endpoint and
// scripts/import-farmer-contacts.js so both apply exactly the same rules.
//
// Expected columns (matched case / spacing-insensitively): Name | Mobile Number
// Optional registration-form columns (all seven fill a full farmer profile):
// Gender | State | District | Village | Species | Pond Size | Stocking Density

export const NAME_KEYS = ['name', 'farmername', 'fullname'];
export const PHONE_KEYS = ['mobilenumber', 'mobile', 'phone', 'phonenumber', 'contact', 'contactnumber'];

// Registration-form fields, same as the app's onboarding. A header matches an
// alias exactly, or starts with it ("Pond Size (acres)" -> pondsize).
export const PROFILE_FIELDS = {
  gender: ['gender', 'sex'],
  state: ['state'],
  district: ['district'],
  village: ['village', 'villagename'],
  species: ['species', 'primaryspecies', 'fishspecies', 'culturespecies'],
  pondSize: ['pondsize', 'pondarea', 'pond'],
  stockingDensity: ['stockingdensity', 'stocking'],
};
export const PROFILE_KEYS = Object.keys(PROFILE_FIELDS);

const PROFILE_LABELS = {
  gender: 'gender',
  state: 'state',
  district: 'district',
  village: 'village',
  species: 'species',
  pondSize: 'pond size',
  stockingDensity: 'stocking density',
};

export const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** The app sends "+91" + 10 digits and looks farmers up by exact match. */
export function normalisePhone(raw) {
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
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const src = String(text).replace(/^﻿/, ''); // Excel's UTF-8 BOM

  for (let i = 0; i < src.length; i += 1) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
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

/** header + body rows -> { rows: [{ name, phone, rowNo }] } or { error }. */
export function pickRows(header, body) {
  const keys = header.map(norm);
  const nameAt = keys.findIndex((k) => NAME_KEYS.includes(k));
  const phoneAt = keys.findIndex((k) => PHONE_KEYS.includes(k));

  const profileAt = {};
  for (const [field, aliases] of Object.entries(PROFILE_FIELDS)) {
    let at = keys.findIndex((k) => aliases.includes(k));
    if (at === -1) at = keys.findIndex((k) => aliases.some((a) => a.length > 4 && k.startsWith(a)));
    if (at !== -1) profileAt[field] = at;
  }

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
      profile: Object.fromEntries(
        Object.entries(profileAt).map(([field, at]) => [field, String(cells[at] ?? '').trim()]),
      ),
    })),
    hasProfileColumns: Object.keys(profileAt).length > 0,
  };
}

const GENDER_VALUES = { male: 'MALE', m: 'MALE', female: 'FEMALE', f: 'FEMALE', other: 'OTHER', o: 'OTHER' };
const SPECIES_VALUES = { fish: 'Fish', shrimp: 'Shrimp', prawn: 'Shrimp', prawns: 'Shrimp', shrimps: 'Shrimp' };

/** "2.5", "2.5 acres", "1,200" -> number, or NaN. */
const toNumber = (v) => {
  const m = String(v).replace(/,/g, '').match(/^\s*(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : NaN;
};

/**
 * Registration-form columns of one row -> a full profile, or why not.
 * Same rules as the app's onboarding (POST /farmers/me).
 * @returns {{ profile: object|null, issues: string[], any: boolean }}
 */
export function parseProfile(raw = {}, name = '') {
  const any = PROFILE_KEYS.some((k) => raw[k]);
  if (!any) return { profile: null, issues: [], any };

  const issues = [];
  const missing = PROFILE_KEYS.filter((k) => !raw[k]).map((k) => PROFILE_LABELS[k]);
  if (missing.length) issues.push(`missing ${missing.join(', ')}`);

  const gender = raw.gender ? GENDER_VALUES[norm(raw.gender)] : undefined;
  if (raw.gender && !gender) issues.push(`gender "${raw.gender}" is not Male, Female or Other`);

  for (const k of ['state', 'district', 'village', 'species']) {
    if (raw[k] && raw[k].length > 120) issues.push(`${PROFILE_LABELS[k]} longer than 120 characters`);
  }

  const pondSize = toNumber(raw.pondSize);
  if (raw.pondSize && !(pondSize > 0 && pondSize <= 1_000_000)) issues.push(`pond size "${raw.pondSize}" is not a positive number`);
  const stockingDensity = toNumber(raw.stockingDensity);
  if (raw.stockingDensity && !(stockingDensity > 0 && stockingDensity <= 1_000_000)) {
    issues.push(`stocking density "${raw.stockingDensity}" is not a positive number`);
  }
  if (name.length < 2) issues.push('name shorter than 2 characters');

  if (issues.length) return { profile: null, issues, any };
  return {
    profile: {
      gender,
      state: raw.state,
      district: raw.district,
      village: raw.village,
      species: SPECIES_VALUES[norm(raw.species)] ?? raw.species,
      pondSize,
      stockingDensity,
    },
    issues,
    any,
  };
}

/**
 * Validate + de-duplicate parsed rows.
 * `profile` is the full registration profile when every form column is filled
 * and valid, else null (`profileIssues` says why, if any column was filled).
 * @returns {{ valid: {name, phone, rowNo, profile, profileIssues}[], skipped: {row, reason}[] }}
 */
export function validateRows(rows) {
  const valid = [];
  const skipped = [];
  const seen = new Map();
  for (const { name, phone, rowNo, profile: rawProfile } of rows) {
    if (!name && !phone) continue; // trailing blank row
    const e164 = normalisePhone(phone);
    if (!name) {
      skipped.push({ row: rowNo, reason: 'missing name' });
      continue;
    }
    if (name.length > 120) {
      skipped.push({ row: rowNo, reason: 'name longer than 120 characters' });
      continue;
    }
    if (!e164) {
      skipped.push({ row: rowNo, reason: 'not a usable mobile number' });
      continue;
    }
    if (seen.has(e164)) {
      skipped.push({ row: rowNo, reason: `duplicate of row ${seen.get(e164)}` });
      continue;
    }
    seen.set(e164, rowNo);
    const { profile, issues } = parseProfile(rawProfile, name);
    valid.push({ name, phone: e164, rowNo, profile, profileIssues: issues });
  }
  return { valid, skipped };
}

/** Mask a phone for logs / console output: +91******3210. */
export const maskPhone = (p) => {
  const s = String(p ?? '');
  return s.length > 4 ? `${s.slice(0, 3)}${'*'.repeat(Math.max(0, s.length - 7))}${s.slice(-4)}` : '****';
};

/**
 * One CSV cell. Quotes when needed, and neutralises spreadsheet formulas
 * (cells starting with = + - @) so an exported file cannot run formulas when
 * opened in Excel. A plain "+<digits>" phone number is left as is.
 */
export function csvCell(value) {
  let s = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s) && !/^\+\d+$/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const toCsv = (header, rows) =>
  `﻿${[header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
