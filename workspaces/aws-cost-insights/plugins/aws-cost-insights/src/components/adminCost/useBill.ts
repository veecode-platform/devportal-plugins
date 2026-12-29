import { useCallback, useEffect, useState } from 'react';
import {
  discoveryApiRef,
  fetchApiRef,
  identityApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import {
  CostInsightsApi,
  costInsightsApiRef,
} from '@backstage-community/plugin-cost-insights';
import {
  Cost,
  Group,
  Project,
} from '@backstage-community/plugin-cost-insights-common';
import { BillDay, fetchBillDays } from '../../api/CostPerAppClient';
import { PeriodChoice, intervalsOf, periodOf, useLoad } from '../costShared';
import { billDaysOf } from '../awsBill/billModel';

// getOrgDailyCost isn't part of the upstream CostInsightsApi contract (a
// plain extra method on CostExplorerClient — see CostExplorerClient.ts).
// This page only ever runs against CostExplorerClient behind
// costInsightsApiRef, so it's safe to widen the type locally for this one
// call rather than touch the upstream package's types.
type CostInsightsApiWithOrg = CostInsightsApi & {
  getOrgDailyCost(intervals: string): Promise<Cost>;
};

/** What the bill covers. `current` is the account whose cost the other tabs split. */
export type BillScope =
  | { kind: 'current' }
  | { kind: 'organization' }
  | { kind: 'group'; id: string }
  | { kind: 'account'; id: string };

const TAG_ANNOTATIONS = [
  'aws.amazon.com/cost-insights-tags',
  'aws.amazon.com/cost-insights-cost-categories',
];

/** The user's groups that have a cost of their own, and the linked accounts. */
export function useBillScopes(): {
  groups: Group[];
  accounts: Project[];
  groupsFailed: boolean;
} {
  const client = useApi(costInsightsApiRef);
  const identityApi = useApi(identityApiRef);
  const catalogApi = useApi(catalogApiRef);
  const [groups, setGroups] = useState<Group[]>([]);
  const [accounts, setAccounts] = useState<Project[]>([]);
  const [groupsFailed, setGroupsFailed] = useState(false);

  useEffect(() => {
    let mounted = true;
    // Only groups whose entity carries the Cost Explorer filter annotation:
    // the backend answers 500 for any other.
    const loadGroups = async (): Promise<Group[]> => {
      const { userEntityRef } = await identityApi.getBackstageIdentity();
      const all = await client.getUserGroups(userEntityRef);
      if (all.length === 0) return [];
      try {
        // Group.id is already a full entity ref; prefixing it again matches
        // nothing and hides every group.
        const { items } = await catalogApi.getEntitiesByRefs({
          entityRefs: all.map(group => group.id),
          fields: ['metadata.annotations'],
        });
        return all.filter((_, index) =>
          TAG_ANNOTATIONS.some(
            key => items[index]?.metadata?.annotations?.[key],
          ),
        );
      } catch {
        // Keep the whole list rather than hide groups that might work.
        return all;
      }
    };
    loadGroups().then(
      list => mounted && setGroups(list),
      () => mounted && setGroupsFailed(true),
    );
    // An older backend has no account list. Then there is nothing to offer.
    Promise.resolve()
      .then(() => client.getGroupProjects(''))
      .then(
        list => mounted && setAccounts(list),
        () => undefined,
      );
    return () => {
      mounted = false;
    };
  }, [client, identityApi, catalogApi]);

  return { groups, accounts, groupsFailed };
}

export function useBillDays(
  scope: BillScope,
  choice: PeriodChoice,
  today: Date,
  unnamed: string,
) {
  const client = useApi(costInsightsApiRef) as CostInsightsApiWithOrg;
  const discoveryApi = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const { from, to } = periodOf(choice, today);
  const intervals = intervalsOf(choice, today);
  const { kind } = scope;
  const id = 'id' in scope ? scope.id : '';

  const load = useCallback(async (): Promise<BillDay[]> => {
    switch (kind) {
      case 'current':
        return fetchBillDays(discoveryApi, fetchApi, { from, to });
      case 'organization':
        return billDaysOf(await client.getOrgDailyCost(intervals), unnamed);
      case 'account':
        return billDaysOf(
          await client.getProjectDailyCost(id, intervals),
          unnamed,
        );
      default:
        return billDaysOf(
          await client.getGroupDailyCost(id, intervals),
          unnamed,
        );
    }
  }, [client, discoveryApi, fetchApi, kind, id, from, to, intervals, unnamed]);
  return useLoad(load);
}
