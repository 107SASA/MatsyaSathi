import path from 'node:path';

import { badRequest } from './httpError.js';
import { safeDisplayName } from './fileUpload.js';

/**
 * File types an agent may send on WhatsApp, detected from magic bytes (never
 * the client's Content-Type). Limits are Meta's Cloud API limits, except
 * documents, which we cap lower than Meta's 100 MB.
 * https://developers.facebook.com/docs/whatsapp/cloud-api/reference/media#supported-media-types
 */
const MB = 1024 * 1024;
export const MEDIA_LIMITS = Object.freeze({
  IMAGE: 5 * MB,
  VIDEO: 16 * MB,
  AUDIO: 16 * MB,
  DOCUMENT: 25 * MB,
});
export const ATTACHMENT_MAX_BYTES = Math.max(...Object.values(MEDIA_LIMITS));

// Inbound files bigger than this are not copied to our bucket.
export const INBOUND_MAX_BYTES = 50 * MB;

const OFFICE_ZIP = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
const OFFICE_LEGACY = {
  doc: 'application/msword',
  xls: 'application/vnd.ms-excel',
  ppt: 'application/vnd.ms-powerpoint',
};

const startsWith = (buf, bytes, offset = 0) => bytes.every((b, i) => buf[offset + i] === b);
const ascii = (buf, start, end) => buf.toString('latin1', start, end);

function looksLikeText(buf) {
  const sample = buf.subarray(0, 4096);
  if (sample.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(sample.subarray(0, sample.length - 4));
    return true;
  } catch {
    return false;
  }
}

/**
 * `{ type, mime, ext }` for a supported outbound attachment, else null.
 * Office formats share containers (ZIP / OLE), so those also need a matching
 * file extension.
 */
export function sniffAttachment(buffer, originalName = '') {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return null;
  const ext = path.extname(String(originalName)).slice(1).toLowerCase();

  if (startsWith(buffer, [0xff, 0xd8, 0xff])) return { type: 'IMAGE', mime: 'image/jpeg', ext: 'jpg' };
  if (startsWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { type: 'IMAGE', mime: 'image/png', ext: 'png' };
  }
  if (startsWith(buffer, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    return { type: 'DOCUMENT', mime: 'application/pdf', ext: 'pdf' };
  }

  // ISO media: "....ftyp<brand>"
  if (buffer.length >= 12 && ascii(buffer, 4, 8) === 'ftyp') {
    const brand = ascii(buffer, 8, 12);
    if (brand.startsWith('M4A')) return { type: 'AUDIO', mime: 'audio/mp4', ext: 'm4a' };
    if (brand.startsWith('3gp')) return { type: 'VIDEO', mime: 'video/3gpp', ext: '3gp' };
    return { type: 'VIDEO', mime: 'video/mp4', ext: 'mp4' };
  }

  if (ascii(buffer, 0, 4) === 'OggS') return { type: 'AUDIO', mime: 'audio/ogg', ext: 'ogg' };
  if (ascii(buffer, 0, 5) === '#!AMR') return { type: 'AUDIO', mime: 'audio/amr', ext: 'amr' };
  if (ascii(buffer, 0, 3) === 'ID3') return { type: 'AUDIO', mime: 'audio/mpeg', ext: 'mp3' };
  // MPEG audio / ADTS AAC frame sync.
  if (buffer[0] === 0xff && (buffer[1] & 0xf6) === 0xf0) return { type: 'AUDIO', mime: 'audio/aac', ext: 'aac' };
  if (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) return { type: 'AUDIO', mime: 'audio/mpeg', ext: 'mp3' };

  if (startsWith(buffer, [0x50, 0x4b, 0x03, 0x04]) && OFFICE_ZIP[ext]) {
    return { type: 'DOCUMENT', mime: OFFICE_ZIP[ext], ext };
  }
  if (startsWith(buffer, [0xd0, 0xcf, 0x11, 0xe0]) && OFFICE_LEGACY[ext]) {
    return { type: 'DOCUMENT', mime: OFFICE_LEGACY[ext], ext };
  }
  if (ext === 'txt' && looksLikeText(buffer)) return { type: 'DOCUMENT', mime: 'text/plain', ext: 'txt' };

  return null;
}

/** Validate an agent's attachment; throws 400 with a message the admin can act on. */
export function validateAttachment({ buffer, originalName }) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw badRequest('The file is empty.');
  const sniffed = sniffAttachment(buffer, originalName);
  if (!sniffed) {
    throw badRequest(
      'Unsupported file type. Send JPG/PNG photos, MP4 videos, MP3/OGG/AAC/M4A audio, or PDF, Word, Excel, PowerPoint or TXT documents.',
    );
  }
  const limit = MEDIA_LIMITS[sniffed.type];
  if (buffer.length > limit) {
    throw badRequest(`${sniffed.type.toLowerCase()} files can be at most ${limit / MB} MB on WhatsApp.`);
  }
  const fallbackName = `${sniffed.type.toLowerCase()}.${sniffed.ext}`;
  return {
    ...sniffed,
    size: buffer.length,
    fileName: originalName ? safeDisplayName(originalName) : fallbackName,
  };
}

/** Extension for storing an inbound file, from its WhatsApp mime type. */
export function extensionForMime(mime) {
  const base = String(mime ?? '').split(';')[0].trim().toLowerCase();
  const known = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'video/mp4': 'mp4',
    'video/3gpp': '3gp',
    'audio/ogg': 'ogg',
    'audio/mpeg': 'mp3',
    'audio/mp4': 'm4a',
    'audio/aac': 'aac',
    'audio/amr': 'amr',
    'application/pdf': 'pdf',
    'text/plain': 'txt',
    ...Object.fromEntries(Object.entries({ ...OFFICE_ZIP, ...OFFICE_LEGACY }).map(([e, m]) => [m, e])),
  };
  return known[base] ?? 'bin';
}

export default { sniffAttachment, validateAttachment, extensionForMime, MEDIA_LIMITS };
