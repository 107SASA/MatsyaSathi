import { asyncHandler } from '../../lib/asyncHandler.js';
import { badRequest } from '../../lib/httpError.js';
import * as uploads from './uploads.service.js';

export const doctorPhoto = asyncHandler(async (req, res) => {
  if (!req.file) throw badRequest('No file was uploaded.');
  const result = await uploads.uploadPhoto({
    buffer: req.file.buffer,
    originalName: req.file.originalname,
    kind: 'DOCTOR_PHOTO',
  });
  res.status(201).json(result);
});

export const tutorialPdf = asyncHandler(async (req, res) => {
  if (!req.file) throw badRequest('No file was uploaded.');
  const result = await uploads.uploadDocument({
    buffer: req.file.buffer,
    originalName: req.file.originalname,
    kind: 'TUTORIAL_PDF',
  });
  res.status(201).json(result);
});

export const farmerPhoto = asyncHandler(async (req, res) => {
  if (!req.file) throw badRequest('No file was uploaded.');
  const result = await uploads.uploadPhoto({
    buffer: req.file.buffer,
    originalName: req.file.originalname,
    kind: 'FARMER_PHOTO',
  });
  res.status(201).json(result);
});
