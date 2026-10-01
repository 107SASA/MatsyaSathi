import { randomUUID } from 'node:crypto';
import path from 'node:path';

import { config } from '../config/env.js';
import { badRequest } from './httpError.js';

// ===========================================================================
// See src/modules/uploads for the routes that accept files (doctor / farmer
// profile photos, via src/lib/spaces.js). POND_IMAGE and DOCTOR_DOC are
// reserved kinds for features not built yet — before wiring those up, the
// following are BUSINESS DECISIONS that must be signed off and then encoded
// here + in the storage layer:
//
//   - Per-feature max size (currently a single MAX_UPLOAD_MB env ceiling).
//   - Exactly which content types each feature accepts (see the allow-lists
//     below — trim them to what the product actually needs).
//   - Retention / deletion policy for documents containing PII.
//   - Whether an AV / malware scan (e.g. ClamAV) runs before the object is
//     marked usable — recommended for doctor documents.
//   - Whether those objects are served publicly or via time-limited signed
//     URLs (profile photos below are public; PII documents should not be).
//
// What IS already decided and enforced by this module:
//   - MIME type is verified from the file's magic bytes, NOT from the
//     client-supplied Content-Type or file extension.
//   - Size is checked server-side against config.uploads.maxBytes.
//   - The stored object key is a random UUID; the original filename is never
//     used for storage (it is only kept as display metadata, sanitised).
// ===========================================================================

// Magic-byte signatures. Keep this list tight — every entry is an accepted type.
const SIGNATURES = [
  { mime: 'image/jpeg', ext: 'jpg', bytes: [0xff, 0xd8, 0xff] },
  { mime: 'image/png', ext: 'png', bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { mime: 'application/pdf', ext: 'pdf', bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] }, // %PDF-
];

// WEBP needs a two-part check: "RIFF" .... "WEBP".
function isWebp(buf) {
  return (
    buf.length >= 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  );
}

export const UPLOAD_KINDS = Object.freeze({
  // Farmer-supplied pond photos.
  POND_IMAGE: { allow: ['image/jpeg', 'image/png', 'image/webp'] },
  // Doctor registration / qualification documents.
  DOCTOR_DOC: { allow: ['image/jpeg', 'image/png', 'application/pdf'] },
  // Doctor profile photo, uploaded by an admin.
  DOCTOR_PHOTO: { allow: ['image/jpeg', 'image/png', 'image/webp'] },
  // Farmer profile photo, uploaded by the farmer themself.
  FARMER_PHOTO: { allow: ['image/jpeg', 'image/png', 'image/webp'] },
  // Consultation prescription uploaded by an admin (image or PDF).
  PRESCRIPTION: { allow: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] },
  // Learning-module PDF uploaded by an admin.
  TUTORIAL_PDF: { allow: ['application/pdf'] },
});

/**
 * Detect the real MIME type of a buffer from its magic bytes.
 * Returns `{ mime, ext }` or `null` when unrecognised.
 */
export function sniffType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return null;
  if (isWebp(buffer)) return { mime: 'image/webp', ext: 'webp' };
  for (const sig of SIGNATURES) {
    if (sig.bytes.every((b, i) => buffer[i] === b)) {
      return { mime: sig.mime, ext: sig.ext };
    }
  }
  return null;
}

/** Strip a client filename down to a safe, display-only label. */
export function safeDisplayName(original) {
  const base = path.basename(String(original || 'file'));
  return base.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 128) || 'file';
}

/**
 * Validate an in-memory upload and produce a randomised storage key.
 *
 * @param {object}  input
 * @param {Buffer}  input.buffer         raw file bytes
 * @param {string}  input.originalName   client-supplied filename (display only)
 * @param {keyof typeof UPLOAD_KINDS} input.kind
 * @returns {{ objectKey: string, mime: string, size: number, displayName: string }}
 * @throws  {HttpError} 400 on oversize / unrecognised / disallowed type
 */
export function validateUpload({ buffer, originalName, kind }) {
  const spec = UPLOAD_KINDS[kind];
  if (!spec) throw new Error(`Unknown upload kind: ${kind}`);

  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw badRequest('Uploaded file is empty.');
  }
  if (buffer.length > config.uploads.maxBytes) {
    throw badRequest(
      `File exceeds the ${Math.floor(
        config.uploads.maxBytes / (1024 * 1024),
      )} MB limit.`,
    );
  }

  const sniffed = sniffType(buffer);
  if (!sniffed) throw badRequest('Unsupported or unrecognised file type.');
  if (!spec.allow.includes(sniffed.mime)) {
    throw badRequest(
      `File type ${sniffed.mime} is not allowed for this upload.`,
    );
  }

  // Storage key is random — never derived from the client filename.
  const objectKey = `${kind.toLowerCase()}/${randomUUID()}.${sniffed.ext}`;

  return {
    objectKey,
    mime: sniffed.mime,
    size: buffer.length,
    displayName: safeDisplayName(originalName),
  };
}

export default { validateUpload, sniffType, safeDisplayName, UPLOAD_KINDS };
