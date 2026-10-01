import { validateUpload } from '../../lib/fileUpload.js';
import { uploadObject } from '../../lib/spaces.js';
import { badRequest } from '../../lib/httpError.js';

/**
 * Validate an in-memory image upload and push it to the bucket.
 *
 * @param {object} input
 * @param {Buffer} input.buffer
 * @param {string} input.originalName
 * @param {'DOCTOR_PHOTO' | 'FARMER_PHOTO'} input.kind
 * @returns {Promise<{ url: string }>}
 */
export async function uploadPhoto({ buffer, originalName, kind }) {
  if (!buffer) throw badRequest('No file was uploaded.');
  const { objectKey, mime } = validateUpload({ buffer, originalName, kind });
  const url = await uploadObject({ buffer, objectKey, mime });
  return { url };
}

/**
 * Validate a document (image or PDF) and push it to the bucket.
 *
 * @param {object} input
 * @param {Buffer} input.buffer
 * @param {string} input.originalName
 * @param {'PRESCRIPTION' | 'TUTORIAL_PDF'} input.kind
 * @returns {Promise<{ url: string, fileName: string, mime: string }>}
 */
export async function uploadDocument({ buffer, originalName, kind }) {
  if (!buffer) throw badRequest('No file was uploaded.');
  const { objectKey, mime, displayName } = validateUpload({ buffer, originalName, kind });
  const url = await uploadObject({ buffer, objectKey, mime });
  return { url, fileName: displayName, mime };
}

export default { uploadPhoto, uploadDocument };
