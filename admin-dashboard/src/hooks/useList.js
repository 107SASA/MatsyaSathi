import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '../lib/api.js';
import { getApiErrorMessage } from '../lib/apiError.js';

/**
 * Fetch a list endpoint and keep it in sync with `params`.
 *
 * Works with both shapes the backend returns:
 *  - paginated envelope: `{ items, page, pageSize, total, totalPages }`
 *  - bare array (e.g. /reports/top-doctors)
 *
 * Returns `{ items, meta, data, loading, error, refetch }`. `refetch()` re-runs
 * the current request — call it after a successful create / update / delete.
 */
export function useList(path, params = {}, { enabled = true } = {}) {
  const [state, setState] = useState({
    items: [],
    meta: null,
    data: null,
    loading: enabled,
    error: null,
  });

  // Stable dependency key so callers can pass a fresh object literal each render.
  const key = JSON.stringify(params ?? {});
  const reqId = useRef(0);

  const run = useCallback(async () => {
    if (!enabled) return;
    const id = ++reqId.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const { data } = await api.get(path, { params: JSON.parse(key) });
      if (id !== reqId.current) return; // a newer request superseded this one
      const isEnvelope = data && Array.isArray(data.items);
      setState({
        items: isEnvelope ? data.items : Array.isArray(data) ? data : [],
        meta: isEnvelope
          ? {
              page: data.page,
              pageSize: data.pageSize,
              total: data.total,
              totalPages: data.totalPages,
            }
          : null,
        data,
        loading: false,
        error: null,
      });
    } catch (err) {
      if (id !== reqId.current) return;
      setState((s) => ({ ...s, loading: false, error: getApiErrorMessage(err) }));
    }
  }, [path, key, enabled]);

  useEffect(() => {
    run();
    return () => {
      reqId.current += 1; // ignore in-flight results after unmount / key change
    };
  }, [run]);

  return { ...state, refetch: run };
}

export default useList;
