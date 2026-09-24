import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';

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

export default { uploadObject };
