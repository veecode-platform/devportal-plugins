import { FC, ReactNode } from 'react';
import Box from '@material-ui/core/Box';
import Divider from '@material-ui/core/Divider';
import Typography from '@material-ui/core/Typography';
import { Link } from '@backstage/core-components';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import {
  CostPerAppLineKey,
  CostPerAppRow,
  CostPerAppTable,
  amountValue,
  comparableTotal,
  unmeasuredRowLines,
} from '../../api/CostPerAppClient';
import {
  AppEntity,
  CostValue,
  DeltaValue,
  LineHelp,
  Load,
  formatShare,
  previousMonth,
  useAppEntity,
} from '../costShared';
import { formatSessions, formatSize } from '../database/format';
import { clusterOf, shareOf } from './appCostModel';

// The cost tab of the app's entity opens on the month shown here, so the
// figures match.
export function ownerTabLink(
  { kind, namespace }: AppEntity,
  app: string,
  month: string,
): string {
  const entity = [namespace, kind, app].map(encodeURIComponent).join('/');
  return `/catalog/${entity}/costs?month=${month}`;
}

const DetailLine: FC<{
  label: string;
  help?: CostPerAppLineKey;
  part?: boolean;
  children: ReactNode;
}> = ({ label, help, part = false, children }) => (
  <Box
    display="flex"
    alignItems="center"
    justifyContent="space-between"
    minHeight={28}
    pl={part ? 2 : 0}
    style={{ gap: 12 }}
  >
    <Box display="flex" alignItems="center" minWidth={0} style={{ gap: 4 }}>
      <Typography
        variant="body2"
        color={part ? 'textSecondary' : 'textPrimary'}
      >
        {label}
      </Typography>
      {help && <LineHelp line={help} />}
    </Box>
    <Typography
      variant="body2"
      component="div"
      noWrap
      color={part ? 'textSecondary' : 'textPrimary'}
      style={{ flexShrink: 0 }}
    >
      {children}
    </Typography>
  </Box>
);

/** One app's month: its total, how it compares, and every line behind it. */
export const AppDetail: FC<{
  row: CostPerAppRow;
  bill: number;
  month: string;
  /** The month before, or null when the month in view is still open. */
  previous: Load<CostPerAppTable> | null;
}> = ({ row, bill, month, previous }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const locale = t('costShared.locale');
  const appEntity = useAppEntity();
  const share = shareOf(row.total, bill);
  const { database } = row;
  const usesDatabase =
    database !== null && (database.sizeBytes > 0 || database.server > 0);

  const before =
    previous?.status === 'ok'
      ? previous.value.rows.find(({ app }) => app === row.app)
      : undefined;

  return (
    <>
      <Typography variant="h4" component="p">
        <CostValue value={row.total} />
      </Typography>
      {share !== null && (
        <Typography variant="body2" color="textSecondary">
          {t('adminCost.ofBill' as any, {
            percent: formatShare(share, locale),
          })}
        </Typography>
      )}
      {previous !== null && previous.status !== 'loading' && (
        <DeltaValue
          current={row.total}
          previous={
            before
              ? comparableTotal(
                  before.total,
                  unmeasuredRowLines(before),
                  unmeasuredRowLines(row),
                )
              : null
          }
          previousMonth={previousMonth(month)}
        />
      )}
      <Box my={1.5}>
        <Divider />
      </Box>
      <DetailLine label={t('adminCost.columns.cluster')}>
        <CostValue value={clusterOf(row)} />
      </DetailLine>
      <DetailLine
        part
        label={t('adminCost.line.clusterDirect')}
        help="clusterDirect"
      >
        <CostValue value={amountValue(row.amounts.clusterDirect)} />
      </DetailLine>
      <DetailLine part label={t('adminCost.line.idle')} help="idle">
        <CostValue value={amountValue(row.amounts.idle)} />
      </DetailLine>
      <DetailLine label={t('costShared.line.database')} help="database">
        <CostValue value={amountValue(row.amounts.database)} />
      </DetailLine>
      {usesDatabase && (
        <>
          <DetailLine part label={t('databaseCost.admin.columns.size')}>
            {formatSize(database.sizeBytes, locale)}
          </DetailLine>
          <DetailLine part label={t('databaseCost.admin.columns.sessions')}>
            {formatSessions(database.avgActiveSessions, locale)}
          </DetailLine>
        </>
      )}
      <DetailLine label={t('costShared.line.files')} help="files">
        <CostValue value={amountValue(row.amounts.files)} />
      </DetailLine>
      <Box mt={1.5}>
        <Typography variant="body2">
          <Link to={ownerTabLink(appEntity, row.app, month)}>
            {t('adminCost.openApp')}
          </Link>
        </Typography>
      </Box>
    </>
  );
};
