import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";

interface AsyncState<T> {
  data: T | undefined;
  error: Error | undefined;
  loading: boolean;
  /** True only on the very first load (use for full-screen spinners). */
  initialLoading: boolean;
  refetch: () => void;
}

/**
 * Minimal data-fetching hook — runs `fetcher` on mount and whenever a value in
 * `deps` changes, with an AbortController so a stale response never lands.
 */
export function useAsyncData<T>(
  fetcher: (signal: AbortSignal) => Promise<T>,
  deps: React.DependencyList = [],
  options: { refetchOnFocus?: boolean } = {},
): AsyncState<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<Error>();
  const [loading, setLoading] = useState(true);
  const loadedOnce = useRef(false);
  const [tick, setTick] = useState(0);
  const refetchOnFocus = options.refetchOnFocus ?? false;

  const refetch = useCallback(() => setTick((t) => t + 1), []);

  useFocusEffect(
    useCallback(() => {
      if (!refetchOnFocus || !loadedOnce.current) return;
      setTick((t) => t + 1);
    }, [refetchOnFocus]),
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(undefined);

    fetcher(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setData(result);
        loadedOnce.current = true;
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === "AbortError") return;
        setError(err instanceof Error ? err : new Error(String(err)));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  return {
    data,
    error,
    loading,
    initialLoading: loading && !loadedOnce.current,
    refetch,
  };
}
