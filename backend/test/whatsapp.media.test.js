// WhatsApp attachments: file-type detection, the media_fetch job, and sending
// agent attachments. No database or network: Prisma, storage and the WhatsApp
// client are injected fakes.
import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.WHATSAPP_MODE = 'live';
process.env.WHATSAPP_PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID || 'PNID';
process.env.WHATSAPP_ACCESS_TOKEN = process.env.WHATSAPP_ACCESS_TOKEN || 'test-token';
process.env.WHATSAPP_APP_SECRET = process.env.WHATSAPP_APP_SECRET || 'test-secret';
process.env.WHATSAPP_VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN || 'test-verify';

const { sniffAttachment, validateAttachment } = await import('../src/lib/whatsappMedia.js');
const { createMediaFetchHandler, createSendHandler } = await import(
  '../src/modules/webhooks/whatsapp.jobs.js'
);

const bytes = (...values) => Buffer.from([...values, ...new Array(32).fill(0)]);
const withAscii = (prefix, text) => Buffer.concat([Buffer.from(prefix), Buffer.from(text), Buffer.alloc(32)]);

test('attachment types are detected from bytes, not the file name', () => {
  assert.equal(sniffAttachment(bytes(0xff, 0xd8, 0xff, 0xe0), 'x.png').mime, 'image/jpeg');
  assert.equal(sniffAttachment(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)).type, 'IMAGE');
  assert.equal(sniffAttachment(Buffer.from('%PDF-1.7\n....')).mime, 'application/pdf');
  assert.equal(sniffAttachment(withAscii([0, 0, 0, 0x18], 'ftypisom')).mime, 'video/mp4');
  assert.equal(sniffAttachment(withAscii([0, 0, 0, 0x18], 'ftypM4A ')).type, 'AUDIO');
  assert.equal(sniffAttachment(Buffer.from('OggS\0\0\0\0')).mime, 'audio/ogg');
  assert.equal(sniffAttachment(Buffer.from('ID3\x03\0\0\0\0')).mime, 'audio/mpeg');
  // Office files need both the container signature and a matching extension.
  assert.equal(sniffAttachment(bytes(0x50, 0x4b, 0x03, 0x04), 'report.docx').ext, 'docx');
  assert.equal(sniffAttachment(bytes(0x50, 0x4b, 0x03, 0x04), 'archive.zip'), null);
  assert.equal(sniffAttachment(Buffer.from('plain notes'), 'notes.txt').mime, 'text/plain');
  // HTML pretending to be a PDF is rejected.
  assert.equal(sniffAttachment(Buffer.from('<html><script>alert(1)</script>'), 'rx.pdf'), null);
});

test('validateAttachment enforces WhatsApp size limits per type', () => {
  const bigJpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(6 * 1024 * 1024)]);
  assert.throws(() => validateAttachment({ buffer: bigJpeg, originalName: 'pond.jpg' }), /at most 5 MB/);
  const ok = validateAttachment({ buffer: Buffer.from('%PDF-1.4 rx'), originalName: 'Prescription Ravi.pdf' });
  assert.equal(ok.type, 'DOCUMENT');
  assert.equal(ok.fileName, 'Prescription_Ravi.pdf');
});

test('media_fetch copies the file to the private bucket and records it', async () => {
  const updates = [];
  const db = {
    message: {
      findUnique: async () => ({ id: 'm1', waMediaId: 'MEDIA_1', mediaKey: null, mediaFailed: false }),
      update: async (args) => updates.push(args),
    },
  };
  const client = {
    downloadMedia: async (id, { maxBytes }) => {
      assert.equal(id, 'MEDIA_1');
      assert.ok(maxBytes > 0);
      return { buffer: Buffer.from('jpegbytes'), mime: 'image/jpeg', size: 9 };
    },
  };
  const stored = [];
  const storage = { uploadPrivateObject: async (args) => stored.push(args) };

  await createMediaFetchHandler({ db, client, storage })({ messageId: 'm1' });

  assert.equal(stored.length, 1);
  assert.match(stored[0].objectKey, /^whatsapp\/inbound\/[0-9a-f-]+\.jpg$/);
  assert.deepEqual(updates[0].data, { mediaKey: stored[0].objectKey, mediaMime: 'image/jpeg', mediaSize: 9 });
});

const NOW = new Date('2026-10-02T12:00:00.000Z');

function sendFakes({ lastInboundAt }) {
  const message = {
    id: 'msg_media',
    direction: 'OUTBOUND',
    status: 'QUEUED',
    body: 'Your prescription',
    mediaType: 'DOCUMENT',
    mediaMime: 'application/pdf',
    mediaFileName: 'rx.pdf',
    mediaKey: 'whatsapp/outbound/abc.pdf',
    conversation: { waContactId: '+919876543210', lastInboundAt },
  };
  const calls = { upload: [], media: [], text: [], updates: [] };
  const db = {
    message: {
      findUnique: async () => message,
      update: async (args) => calls.updates.push(args),
      updateMany: async (args) => calls.updates.push(args),
    },
  };
  const client = {
    uploadMedia: async (args) => {
      calls.upload.push(args);
      return 'META_MEDIA_9';
    },
    sendMedia: async (...args) => {
      calls.media.push(args);
      return { waMessageId: 'wamid.media' };
    },
    sendText: async (...args) => calls.text.push(args),
    sendTemplate: async () => {
      throw new Error('templates cannot carry attachments');
    },
  };
  const storage = { getObjectBuffer: async (key) => Buffer.from(`file:${key}`) };
  return { db, client, storage, calls };
}

test('agent attachment inside 24h -> uploaded to Meta and sent by media id', async () => {
  const { db, client, storage, calls } = sendFakes({ lastInboundAt: new Date(NOW - 60 * 60 * 1000) });

  await createSendHandler({ db, client, storage, now: () => NOW })({ messageId: 'msg_media' });

  assert.equal(calls.upload[0].mime, 'application/pdf');
  assert.equal(calls.upload[0].fileName, 'rx.pdf');
  const [to, media] = calls.media[0];
  assert.equal(to, '+919876543210');
  assert.deepEqual(media, {
    type: 'DOCUMENT',
    mediaId: 'META_MEDIA_9',
    caption: 'Your prescription',
    fileName: 'rx.pdf',
  });
  assert.deepEqual(calls.updates[0].data, { status: 'SENT', waMessageId: 'wamid.media' });
});

test('agent attachment outside 24h -> marked FAILED, never retried', async () => {
  const { db, client, storage, calls } = sendFakes({ lastInboundAt: new Date(NOW - 30 * 60 * 60 * 1000) });

  await assert.rejects(
    createSendHandler({ db, client, storage, now: () => NOW })({ messageId: 'msg_media' }),
    (err) => err.retryable === false,
  );
  assert.equal(calls.media.length, 0);
  assert.deepEqual(calls.updates[0].data, { status: 'FAILED' });
});
