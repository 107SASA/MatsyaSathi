/**
 * The backend error envelope is always `{ error: { message, requestId } }`.
 * Validation failures (400) pack every field into one string:
 *   "name: name is too short; experienceYears: Expected number"
 */

export function getApiErrorMessage(err, fallback = 'Something went wrong. Please try again.') {
  return (
    err?.response?.data?.error?.message ??
    err?.message ??
    fallback
  );
}

/**
 * Best-effort split of a 400 validation message into `{ field: message }`.
 * Anything that doesn't look field-scoped is returned under `_form`.
 */
export function parseFieldErrors(err) {
  const status = err?.response?.status;
  const raw = err?.response?.data?.error?.message;
  if (status !== 400 || typeof raw !== 'string') {
    return { _form: getApiErrorMessage(err) };
  }

  const out = {};
  for (const part of raw.split(';')) {
    const seg = part.trim();
    if (!seg) continue;
    const idx = seg.indexOf(':');
    if (idx === -1) {
      out._form = out._form ? `${out._form} ${seg}` : seg;
      continue;
    }
    const field = seg.slice(0, idx).trim();
    const message = seg.slice(idx + 1).trim();
    // "body" / the source name means it wasn't tied to a field.
    if (!field || field === 'body' || field === 'query' || field === 'params') {
      out._form = message;
    } else {
      out[field] = message;
    }
  }
  return out;
}
