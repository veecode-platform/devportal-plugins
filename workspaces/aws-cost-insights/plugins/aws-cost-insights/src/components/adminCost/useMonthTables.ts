import { useCallback } from 'react';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import {
  CostPerAppTable,
  fetchCostPerAppTable,
} from '../../api/CostPerAppClient';
import { Months, useMonths } from '../costShared';

export function useMonthTables(
  months: ReadonlyArray<string>,
): Months<CostPerAppTable> {
  const discoveryApi = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const load = useCallback(
    (month: string) => fetchCostPerAppTable(discoveryApi, fetchApi, month),
    [discoveryApi, fetchApi],
  );
  return useMonths(load, months);
}
