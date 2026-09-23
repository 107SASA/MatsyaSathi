import { z } from 'zod';

import { badRequest } from './httpError.js';

/** Reject unknown fields on mutation routes that take no body. */
export const emptyBodySchema = z.object({}).strict();

/**
 * Parse `req[source]` with a zod schema, replacing it with the parsed value.
 * On failure throws a 400 with a compact field summary.
 */
export const validate =
  (schema, source = 'body') =>
  (req, _res, next) => {
    const result = schema.safeParse(req[source] ?? {});
    if (!result.success) {
      const details = result.error.issues
        .map((i) => `${i.path.join('.') || source}: ${i.message}`)
        .join('; ');
      return next(badRequest(details));
    }
    req[source] = result.data;
    return next();
  };

export default validate;
