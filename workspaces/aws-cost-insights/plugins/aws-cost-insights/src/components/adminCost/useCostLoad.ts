import { useEffect, useState } from 'react';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import {
  CostPerAppError,
  CostPerAppSortKey,
  CostPerAppTable,
  fetchCostPerAppTable,
} from '../../api/CostPerAppClient';

export type LoadError = {
  message: string;
  source?: string;
  status?: number;
};

export type Load<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ok'; value: T }
  | { status: 'error'; error: LoadError };

export type HistoryEntry = { month: string; load: Load<CostPerAppTable> };

function toLoadError(err: unknown): LoadError {
  return {
    message: err instanceof Error ? err.message : '',
    source: err instanceof CostPerAppError ? err.source : undefined,
    status: err instanceof CostPerAppError ? err.status : undefined,
  };
}

// Each result is tagged with the request that produced it, so a slow answer
// for a month the user has already left never shows under the new month.
export function useCostTable(
  month: string,
  sort: CostPerAppSortKey,
  reloadKey: number,
  enabled: boolean,
): Load<CostPerAppTable> {
  const discoveryApi = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const requestKey = `${month}|${sort}|${reloadKey}`;
  const [state, setState] = useState<{
    key: string;
    load: Load<CostPerAppTable>;
  }>({ key: '', load: { status: 'idle' } });

  useEffect(() => {
    if (!enabled) return undefined;
    let mounted = true;
    fetchCostPerAppTable(discoveryApi, fetchApi, month, sort)
      .then(value => {
        if (mounted)
          setState({ key: requestKey, load: { status: 'ok', value } });
      })
      .catch(err => {
        if (mounted) {
          setState({
            key: requestKey,
            load: { status: 'error', error: toLoadError(err) },
          });
        }
      });
    return () => {
      mounted = false;
    };
  }, [discoveryApi, fetchApi, month, sort, enabled, requestKey]);

  if (!enabled) return { status: 'idle' };
  if (state.key !== requestKey) return { status: 'loading' };
  return state.load;
}

// The six closed months are fetched in parallel, and only when the history
// view is mounted. One failing month does not stop the others.
export function useCostHistory(
  months: string[],
  attempt: number,
): HistoryEntry[] {
  const discoveryApi = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const monthsKey = months.join(',');
  const requestKey = `${monthsKey}|${attempt}`;
  const [state, setState] = useState<{
    key: string;
    entries: HistoryEntry[];
  }>({ key: '', entries: [] });

  useEffect(() => {
    const list = monthsKey.split(',');
    let mounted = true;
    const settle = (month: string, load: Load<CostPerAppTable>) => {
      if (!mounted) return;
      setState(prev =>
        prev.key !== requestKey
          ? prev
          : {
              key: requestKey,
              entries: prev.entries.map(entry =>
                entry.month === month ? { month, load } : entry,
              ),
            },
      );
    };
    setState({
      key: requestKey,
      entries: list.map(month => ({ month, load: { status: 'loading' } })),
    });
    list.forEach(month => {
      fetchCostPerAppTable(discoveryApi, fetchApi, month, 'total').then(
        value => settle(month, { status: 'ok', value }),
        err => settle(month, { status: 'error', error: toLoadError(err) }),
      );
    });
    return () => {
      mounted = false;
    };
  }, [discoveryApi, fetchApi, monthsKey, requestKey]);

  if (state.key !== requestKey) {
    return months.map(month => ({ month, load: { status: 'loading' } }));
  }
  return state.entries;
}
