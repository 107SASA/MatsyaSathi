import { asyncHandler } from '../../lib/asyncHandler.js';
import { badRequest } from '../../lib/httpError.js';
import { uploadDocument } from '../uploads/uploads.service.js';
import * as enquiries from './enquiries.service.js';

export const create = asyncHandler(async (req, res) => {
  res.status(201).json(await enquiries.createEnquiry(req.user, req.body));
});

export const list = asyncHandler(async (req, res) => {
  res.json(await enquiries.listEnquiries(req.query));
});

export const listMine = asyncHandler(async (req, res) => {
  res.json(await enquiries.listMyEnquiries(req.user, req.query));
});

export const rate = asyncHandler(async (req, res) => {
  res.json(await enquiries.rateEnquiry(req.user, req.params.id, req.body.rating));
});

export const update = asyncHandler(async (req, res) => {
  res.json(await enquiries.updateEnquiry(req.params.id, req.body));
});

export const prescription = asyncHandler(async (req, res) => {
  if (!req.file) throw badRequest('No file was uploaded.');
  const uploaded = await uploadDocument({
    buffer: req.file.buffer,
    originalName: req.file.originalname,
    kind: 'PRESCRIPTION',
  });
  res.status(201).json(
    await enquiries.attachPrescription(req.params.id, {
      url: uploaded.url,
      fileName: uploaded.fileName,
    }),
  );
});
