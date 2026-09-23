import { useCallback, useState } from 'react';

import { parseFieldErrors } from '../lib/apiError.js';

/**
 * Wrap a one-shot write call (create / update / delete).
 *
 *   const save = useMutation((values) => api.post('/doctors', values));
 *   await save.mutate(values);   // throws on failure
 *
 * On failure `save.fieldErrors` holds `{ field: message, _form?: string }`
 * parsed from the backend's 400 envelope, and `save.error` the headline string.
 */
export function useMutation(fn) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState(null);

  const reset = useCallback(() => {
    setError(null);
    setFieldErrors(null);
  }, []);

  const mutate = useCallback(
    async (...args) => {
      setBusy(true);
      setError(null);
      setFieldErrors(null);
      try {
        const res = await fn(...args);
        return res?.data ?? res;
      } catch (err) {
        const parsed = parseFieldErrors(err);
        setFieldErrors(parsed);
        setError(parsed._form ?? Object.values(parsed)[0] ?? 'Request failed.');
        throw err;
      } finally {
        setBusy(false);
      }
    },
    [fn],
  );

  return { mutate, busy, error, fieldErrors, reset };
}

export default useMutation;
