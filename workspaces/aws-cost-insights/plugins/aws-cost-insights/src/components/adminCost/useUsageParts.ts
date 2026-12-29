import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { ClusterCost, DatabaseServer } from '../../api/CostPerAppClient';
import { SplitPart, useCostColors } from '../costShared';

const drawn = (part: SplitPart, always: boolean) =>
  always || (part.value !== null && part.value > 0);

/** Who used the cluster's capacity, as shares of the whole of it. */
export function useClusterParts(usage: ClusterCost['usage']): SplitPart[] {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const colors = useCostColors();
  if (!usage) return [];
  return [
    {
      key: 'apps',
      label: t('adminCost.split.apps'),
      value: usage.apps,
      color: colors.group.running,
    },
    {
      key: 'platform',
      label: t('adminCost.platform'),
      value: usage.platform,
      color: colors.platform,
    },
    {
      key: 'other',
      label: t('adminCost.cluster.otherUse'),
      value: usage.other,
      color: colors.unassigned,
    },
    {
      key: 'idle',
      label: t('adminCost.cluster.idle'),
      value: usage.idle,
      color: colors.idle,
    },
  ].filter(part => drawn(part, part.key !== 'other'));
}

/** Who kept the shared database server busy, as shares of its month. */
export function useDatabaseParts(server: DatabaseServer | null): SplitPart[] {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const colors = useCostColors();
  if (!server) return [];
  const shareOfServer = (amount: number) =>
    server.instanceCost > 0 ? amount / server.instanceCost : 0;
  return [
    {
      key: 'apps',
      label: t('adminCost.split.apps'),
      value: shareOfServer(server.usedByApps),
      color: colors.group.running,
    },
    {
      key: 'other',
      label: t('databaseCost.admin.otherDatabases'),
      value: shareOfServer(server.usedByOther),
      color: colors.unassigned,
    },
    {
      key: 'idle',
      label: t('databaseCost.admin.idle'),
      value: shareOfServer(server.unused),
      color: colors.idle,
    },
  ].filter(part => drawn(part, part.key !== 'other'));
}
