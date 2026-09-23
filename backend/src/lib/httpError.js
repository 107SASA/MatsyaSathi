// Small helper for throwing errors the central errorHandler understands.
// `errorHandler` reads `err.status` and only exposes the message for < 500.
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

export const badRequest = (msg) => new HttpError(400, msg);
export const unauthorized = (msg = 'Unauthorized') => new HttpError(401, msg);
export const forbidden = (msg = 'Forbidden') => new HttpError(403, msg);
export const notFound = (msg = 'Not found') => new HttpError(404, msg);
export const conflict = (msg = 'Conflict') => new HttpError(409, msg);
export const tooManyRequests = (msg = 'Too many requests') =>
  new HttpError(429, msg);
export const serviceUnavailable = (msg = 'Service temporarily unavailable') =>
  new HttpError(503, msg);

export default HttpError;
