import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

import { config } from '../config/env.js';

// Single shared client for the S3-compatible bucket (DigitalOcean Spaces in
// prod, MinIO in dev — see backend/.env.example).
const client = new S3Client({
  endpoint: config.s3.endpoint,
  region: config.s3.region,
  // Path-style ("endpoint/bucket/key") works for both MinIO and Spaces and
  // avoids relying on bucket-subdomain DNS resolution.
  forcePathStyle: true,
  credentials: config.s3.accessKeyId
    ? { accessKeyId: config.s3.accessKeyId, secretAccessKey: config.s3.secretAccessKey }
    : undefined,
});

function publicUrlFor(objectKey) {
  const base = config.s3.publicUrl || `${config.s3.endpoint}/${config.s3.bucket}`;
  return `${base.replace(/\/+$/, '')}/${objectKey}`;
}

/**
 * Upload a validated in-memory file to the bucket and return its public URL.
 * Callers must run the buffer through `validateUpload` first — this function
 * does no type/size checking of its own.
 *
 * @param {object} input
 * @param {Buffer} input.buffer
 * @param {string} input.objectKey
 * @param {string} input.mime
 * @returns {Promise<string>} public URL
 */
export async function uploadObject({ buffer, objectKey, mime }) {
  await client.send(
    new PutObjectCommand({
      Bucket: config.s3.bucket,
      Key: objectKey,
      Body: buffer,
      ContentType: mime,
      ACL: 'public-read',
    }),
  );
  return publicUrlFor(objectKey);
}

/**
 * Upload a file that must NOT be publicly readable (WhatsApp attachments -
 * farm photos, prescriptions). Served only through authenticated API routes.
 */
export async function uploadPrivateObject({ buffer, objectKey, mime }) {
  await client.send(
    new PutObjectCommand({
      Bucket: config.s3.bucket,
      Key: objectKey,
      Body: buffer,
      ContentType: mime,
      ACL: 'private',
    }),
  );
}

/** Stream an object back: `{ body (Readable), contentType, contentLength }`. */
export async function getObjectStream(objectKey) {
  const out = await client.send(new GetObjectCommand({ Bucket: config.s3.bucket, Key: objectKey }));
  return { body: out.Body, contentType: out.ContentType, contentLength: out.ContentLength };
}

/** Whole object in memory - only for files already size-capped on upload. */
export async function getObjectBuffer(objectKey) {
  const { body } = await getObjectStream(objectKey);
  return Buffer.from(await body.transformToByteArray());
}

/**
 * Delete an object previously returned by `uploadObject`, given its public URL.
 * URLs outside our bucket (e.g. an external photo link) are ignored.
 * @returns {Promise<boolean>} whether a delete was sent
 */
export async function deletePublicObjectByUrl(url) {
  const prefix = publicUrlFor('');
  if (typeof url !== 'string' || !url.startsWith(prefix)) return false;
  const objectKey = decodeURIComponent(url.slice(prefix.length).split('?')[0]);
  if (!objectKey) return false;
  await client.send(new DeleteObjectCommand({ Bucket: config.s3.bucket, Key: objectKey }));
  return true;
}

export default { uploadObject, uploadPrivateObject, getObjectStream, getObjectBuffer, deletePublicObjectByUrl };
