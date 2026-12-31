import { useCallback } from 'react';
import { CompoundEntityRef } from '@backstage/catalog-model';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import {
  AppCost,
  CostPerAppError,
  fetchAppCost,
} from '../../api/CostPerAppClient';
import { Months, useMonths } from '../costShared';

/**
 * The app's cost in each of the given months, null for a month in which it had
 * none. The callback depends on the fields of the ref, so a caller may build a
 * new ref on every render.
 */
export function useAppCostMonths(
  { namespace, kind, name }: CompoundEntityRef,
  months: ReadonlyArray<string>,
): Months<AppCost | null> {
  const discoveryApi = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const load = useCallback(
    async (month: string) => {
      const ref = { namespace, kind, name };
      try {
        return await fetchAppCost(discoveryApi, fetchApi, ref, month);
      } catch (err) {
        if (err instanceof CostPerAppError && err.status === 404) return null;
        throw err;
      }
    },
    [discoveryApi, fetchApi, namespace, kind, name],
  );
  return useMonths(load, months);
}
