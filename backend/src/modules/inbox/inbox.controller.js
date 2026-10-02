import { badRequest } from '../../lib/httpError.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import * as inbox from './inbox.service.js';

export const list = asyncHandler(async (req, res) => {
  res.json(await inbox.listConversations(req.user.id, req.query));
});

export const agents = asyncHandler(async (_req, res) => {
  res.json(await inbox.listAgents());
});

export const getOne = asyncHandler(async (req, res) => {
  res.json(await inbox.getConversation(req.user.id, req.params.id));
});

export const messages = asyncHandler(async (req, res) => {
  res.json(await inbox.listMessages(req.params.id, req.query));
});

export const reply = asyncHandler(async (req, res) => {
  res.status(201).json(await inbox.reply(req.user.id, req.params.id, req.body));
});

export const sendAttachment = asyncHandler(async (req, res) => {
  if (!req.file) throw badRequest('Choose a file to send.');
  res.status(201).json(
    await inbox.sendAttachment(req.user.id, req.params.id, {
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      caption: req.body.caption,
    }),
  );
});

// Types a browser may render inline. Anything else (HTML, SVG, scripts sent
// as "documents") is forced to download so it can never run in our origin.
const INLINE_MIME = /^(image\/(jpeg|png|webp|gif)|video\/|audio\/|application\/pdf$)/;

export const media = asyncHandler(async (req, res) => {
  const file = await inbox.getMessageMedia(req.params.messageId);
  const inline = INLINE_MIME.test(file.mime);
  const ascii = file.fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  res.set({
    'Content-Type': inline ? file.mime : 'application/octet-stream',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
    'Cache-Control': 'private, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
    'X-Original-Content-Type': file.mime,
  });
  if (file.size) res.set('Content-Length', String(file.size));
  file.body.on('error', (err) => res.destroy(err));
  file.body.pipe(res);
});

export const assign = asyncHandler(async (req, res) => {
  res.json(await inbox.assign(req.user.id, req.params.id, req.body));
});

export const resolve = asyncHandler(async (req, res) => {
  res.json(await inbox.resolve(req.user.id, req.params.id));
});

export const read = asyncHandler(async (req, res) => {
  res.json(await inbox.markRead(req.user.id, req.params.id));
});

export const takeOver = asyncHandler(async (req, res) => {
  res.json(await inbox.takeOver(req.user.id, req.params.id));
});
