// Farmer roster CSV helpers, shared by the admin import endpoint and
// scripts/import-farmer-contacts.js so both apply exactly the same rules.
//
// Expected columns (matched case / spacing-insensitively): Name | Mobile Number

export const NAME_KEYS = ['name', 'farmername', 'fullname'];
export const PHONE_KEYS = ['mobilenumber', 'mobile', 'phone', 'phonenumber', 'contact', 'contactnumber'];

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

/**
 * Validate + de-duplicate parsed rows.
 * @returns {{ valid: {name, phone}[], skipped: {row, reason}[] }}
 */
export function validateRows(rows) {
  const valid = [];
  const skipped = [];
  const seen = new Map();
  for (const { name, phone, rowNo } of rows) {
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
    valid.push({ name, phone: e164 });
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
