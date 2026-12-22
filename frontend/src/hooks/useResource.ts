import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
import { errorMessage } from '../components/ui';
import { notifyOperationUpdate, subscribeOperationUpdates } from '../services/operationUpdates';
import { createRequestRunner } from '../services/requestRunner';
type ResourceOptions = { enabled?: boolean; refreshOnChange?: boolean };
export function useResource<T>(url: string, params: Record<string, unknown>, initial: T, poll = 30000, options: ResourceOptions = {}) {
  const { enabled = true, refreshOnChange = true } = options;
  const [data, setData] = useState<T>(initial), [loading, setLoading] = useState(enabled), [error, setError] = useState(''), [updated, setUpdated] = useState('');
  const key = JSON.stringify(params);
  const runner = useRef<ReturnType<typeof createRequestRunner>>();
  const reload = useCallback(() => runner.current?.run() || Promise.resolve(), [url, key, enabled]);
  useEffect(() => {
    if (!enabled) { setLoading(false); return; }
    setLoading(true); setError('');
    const current = createRequestRunner(async signal => {
      setLoading(true);
      try {
        const result = await api.get<T>(url, { params: JSON.parse(key), signal });
        if (!signal.aborted) { setData(result.data); setError(''); setUpdated(new Date().toLocaleTimeString('pt-BR')); }
      } catch (error) { if (!signal.aborted) setError(errorMessage(error)); }
      finally { if (!signal.aborted) setLoading(false); }
    });
    runner.current = current;
    const debounce = setTimeout(() => { void current.run(); }, 200);
    const timer = poll ? setInterval(() => { if (!document.hidden) void current.run(); }, poll) : undefined;
    const unsubscribe = refreshOnChange ? subscribeOperationUpdates(() => { void current.run(); }) : () => {};
    return () => {
      current.dispose(); if (runner.current === current) runner.current = undefined;
      clearTimeout(debounce); if (timer) clearInterval(timer); unsubscribe();
    };
  }, [url, key, poll, enabled, refreshOnChange]);
  return { data, loading, error, updated, reload };
}
export const notifyChange = notifyOperationUpdate;
