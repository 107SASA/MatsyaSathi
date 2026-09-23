import { useCallback, useState } from "react";
import { ApiError } from "../lib/api";

interface MutationState<A extends unknown[], R> {
  run: (...args: A) => Promise<R | undefined>;
  loading: boolean;
  error: ApiError | Error | undefined;
  fieldErrors: Record<string, string>;
  reset: () => void;
}

/** One-shot async action with loading + parsed field errors (forms, submit buttons). */
export function useMutation<A extends unknown[], R>(
  fn: (...args: A) => Promise<R>,
  opts: { onSuccess?: (result: R) => void; onError?: (err: Error) => void } = {},
): MutationState<A, R> {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiError | Error>();

  const reset = useCallback(() => setError(undefined), []);

  const run = useCallback(
    async (...args: A) => {
      setLoading(true);
      setError(undefined);
      try {
        const result = await fn(...args);
        opts.onSuccess?.(result);
        return result;
      } catch (err) {
        const e = err instanceof Error ? err : new Error(String(err));
        setError(e);
        opts.onError?.(e);
        return undefined;
      } finally {
        setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fn],
  );

  return {
    run,
    loading,
    error,
    fieldErrors: error instanceof ApiError ? error.fieldErrors : {},
    reset,
  };
}
