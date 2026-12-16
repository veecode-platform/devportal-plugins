import { useEffect, useMemo, useState } from 'react';
import { CompoundEntityRef } from '@backstage/catalog-model';
import {
  DiscoveryApi,
  FetchApi,
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import {
  AppCost,
  CostPerAppError,
  fetchAppCost,
} from '../../api/CostPerAppClient';
import { closedMonthsEndingAt } from './months';

export type MonthState =
  | { status: 'loading' }
  | { status: 'ready'; cost: AppCost }
  | { status: 'no-cost' }
  | { status: 'error'; source?: string };

// Never rejects: a failed month becomes a state the view can explain.
async function loadMonth(
  discoveryApi: DiscoveryApi,
  fetchApi: FetchApi,
  entityRef: CompoundEntityRef,
  month: string,
): Promise<MonthState> {
  try {
    return {
      status: 'ready',
      cost: await fetchAppCost(discoveryApi, fetchApi, entityRef, month),
    };
  } catch (err) {
    if (err instanceof CostPerAppError && err.status === 404) {
      return { status: 'no-cost' };
    }
    return {
      status: 'error',
      source: err instanceof CostPerAppError ? err.source : undefined,
    };
  }
}

// The effects depend on the ref's fields, not on the object, so a caller may
// build a new ref on every render.
export function useAppCostMonth(entityRef: CompoundEntityRef, month: string) {
  const { namespace, kind, name } = entityRef;
  const discoveryApi = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<MonthState>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    setState({ status: 'loading' });
    loadMonth(discoveryApi, fetchApi, { namespace, kind, name }, month).then(
      next => {
        if (active) setState(next);
      },
    );
    return () => {
      active = false;
    };
  }, [discoveryApi, fetchApi, namespace, kind, name, month, attempt]);

  return { state, retry: () => setAttempt(count => count + 1) };
}

// Mounted only when the history view is open, so its six months load on demand.
export function useAppCostHistory(
  entityRef: CompoundEntityRef,
  lastClosed: string,
): Record<string, MonthState> {
  const { namespace, kind, name } = entityRef;
  const discoveryApi = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const months = useMemo(
    () => closedMonthsEndingAt(lastClosed, 6),
    [lastClosed],
  );
  const [states, setStates] = useState<Record<string, MonthState>>({});

  useEffect(() => {
    let active = true;
    Promise.all(
      months.map(async month => {
        const state = await loadMonth(
          discoveryApi,
          fetchApi,
          { namespace, kind, name },
          month,
        );
        return [month, state] as const;
      }),
    ).then(entries => {
      if (active) setStates(Object.fromEntries(entries));
    });
    return () => {
      active = false;
    };
  }, [discoveryApi, fetchApi, namespace, kind, name, months]);

  return states;
}
