import { FC, ReactNode } from 'react';
import Box from '@material-ui/core/Box';
import Table from '@material-ui/core/Table';
import TableBody from '@material-ui/core/TableBody';
import TableCell from '@material-ui/core/TableCell';
import TableHead from '@material-ui/core/TableHead';
import TableRow from '@material-ui/core/TableRow';
import Typography from '@material-ui/core/Typography';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { ClusterCost, CostPerAppTable } from '../../api/CostPerAppClient';
import {
  BarList,
  CardSkeleton,
  CostCard,
  CostGrid,
  CostValue,
  FigureHelp,
  ScrollArea,
  ShareLegend,
  SplitBar,
  formatShare,
  useCostColors,
} from '../costShared';
import { formatSessions, formatSize } from '../database/format';
import { GlobalClusterCostCard } from '../GlobalClusterCostCard';
import { MonthCoverage, MonthProblem } from './MonthNotes';
import { TabProps } from './tabs';
import {
  FIGURES_MAX_WIDTH,
  UsageFigures,
  databaseIdle,
  useClusterIdle,
} from './UsageFigures';
import { useClusterParts, useDatabaseParts } from './useUsageParts';

/** What the cost is made of. It takes the same height in both cards. */
const Parts: FC<{
  parts: Array<{ label: string; value: number | null; help?: string }>;
}> = ({ parts }) => (
  <Box
    display="grid"
    gridTemplateColumns="repeat(2, minmax(0, 1fr))"
    gridGap={16}
    mb={2}
    maxWidth={FIGURES_MAX_WIDTH}
  >
    {parts.map(({ label, value, help }) => (
      <div key={label}>
        <Box display="flex" alignItems="center" height={24} style={{ gap: 4 }}>
          <Typography
            variant="body2"
            color="textSecondary"
            noWrap
            title={label}
          >
            {label}
          </Typography>
          {help && <FigureHelp label={label} help={help} />}
        </Box>
        <Typography variant="body1" component="div">
          <CostValue value={value} />
        </Typography>
      </div>
    ))}
  </Box>
);

const Note: FC<{ children: ReactNode }> = ({ children }) => (
  <Typography variant="body2" color="textSecondary" style={{ marginTop: 8 }}>
    {children}
  </Typography>
);

const DatabaseContent: FC<{ table: CostPerAppTable }> = ({ table }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const locale = t('costShared.locale');
  const server = table.databaseServer;
  const parts = useDatabaseParts(server);
  if (!server) return <Note>{t('databaseCost.admin.notMeasured')}</Note>;

  // Only the apps that keep data there; the others would be rows of zeros.
  const users = table.rows.flatMap(({ app, database }) =>
    database &&
    (database.sizeBytes > 0 || database.server > 0 || database.data > 0)
      ? [{ app, ...database }]
      : [],
  );
  // Under the platform rule idle is never charged to an app.
  const showIdle = server.idleRule === 'share';
  const headers = [
    t('databaseCost.admin.columns.size'),
    t('databaseCost.admin.columns.sessions'),
    t('databaseCost.admin.columns.share'),
    t('databaseCost.admin.columns.server'),
    ...(showIdle ? [t('databaseCost.admin.idle')] : []),
    t('databaseCost.admin.columns.data'),
  ];
  const cell = {
    paddingLeft: 8,
    paddingRight: 8,
    whiteSpace: 'nowrap',
  } as const;

  return (
    <>
      <UsageFigures
        hint={t('databaseCost.admin.hint')}
        total={server.instanceCost + server.dataCost}
        idle={databaseIdle(server)}
      />
      <Parts
        parts={[
          {
            label: t('databaseCost.admin.instanceCost'),
            value: server.instanceCost,
          },
          { label: t('databaseCost.admin.dataCost'), value: server.dataCost },
        ]}
      />
      <SplitBar
        label={t('databaseCost.admin.barLabel')}
        parts={parts}
        unit="share"
      />
      <ShareLegend parts={parts.filter(({ key }) => key !== 'idle')} />
      <Note>{t('databaseCost.admin.barCaption')}</Note>
      <Note>
        {t(
          showIdle
            ? 'databaseCost.admin.idleRule.share'
            : 'databaseCost.admin.idleRule.platform',
        )}
      </Note>
      {users.length > 0 && (
        <Box mt={2}>
          <ScrollArea>
            <Table size="small" aria-label={t('databaseCost.admin.title')}>
              <TableHead>
                <TableRow>
                  <TableCell style={cell}>
                    {t('databaseCost.admin.columns.app')}
                  </TableCell>
                  {headers.map(header => (
                    <TableCell key={header} align="right" style={cell}>
                      {header}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {users.map(user => (
                  <TableRow key={user.app}>
                    <TableCell style={cell}>{user.app}</TableCell>
                    <TableCell align="right" style={cell}>
                      {formatSize(user.sizeBytes, locale)}
                    </TableCell>
                    <TableCell align="right" style={cell}>
                      {formatSessions(user.avgActiveSessions, locale)}
                    </TableCell>
                    <TableCell align="right" style={cell}>
                      {formatShare(user.capacityShare, locale)}
                    </TableCell>
                    <TableCell align="right" style={cell}>
                      <CostValue value={user.server} />
                    </TableCell>
                    {showIdle && (
                      <TableCell align="right" style={cell}>
                        <CostValue value={user.idle} />
                      </TableCell>
                    )}
                    <TableCell align="right" style={cell}>
                      <CostValue value={user.data} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ScrollArea>
        </Box>
      )}
    </>
  );
};

const ClusterContent: FC<{ cluster: ClusterCost | undefined }> = ({
  cluster,
}) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const colors = useCostColors();
  const locale = t('costShared.locale');
  const usage = cluster?.usage ?? null;
  const parts = useClusterParts(usage);
  const idle = useClusterIdle(cluster);
  if (!cluster) return <Note>{t('adminCost.cluster.notMeasured')}</Note>;
  return (
    <>
      <UsageFigures
        hint={t('adminCost.cluster.hint')}
        total={cluster.machines + cluster.controlPlane}
        idle={idle}
      />
      <Parts
        parts={[
          {
            label: t('adminCost.cluster.machines'),
            value: cluster.machines,
            help: t('adminCost.cluster.machinesHelp'),
          },
          {
            label: t('adminCost.cluster.controlPlane'),
            value: cluster.controlPlane,
          },
        ]}
      />
      {usage ? (
        <>
          <SplitBar
            label={t('adminCost.cluster.barLabel')}
            parts={parts}
            unit="share"
          />
          <ShareLegend parts={parts.filter(({ key }) => key !== 'idle')} />
          <Note>{t('adminCost.cluster.estimate')}</Note>
          {usage.platformNamespaces.length > 0 && (
            <Box mt={2}>
              <BarList
                label={t('adminCost.cluster.platformServices')}
                color={colors.platform}
                headers={{
                  name: t('adminCost.cluster.platformServices'),
                  value: t('adminCost.cluster.ofCluster'),
                }}
                items={usage.platformNamespaces.map(({ namespace, share }) => ({
                  key: namespace,
                  name: namespace,
                  value: share,
                }))}
                renderValue={value => formatShare(value ?? 0, locale)}
              />
            </Box>
          )}
        </>
      ) : (
        <Note>{t('adminCost.cluster.notMeasured')}</Note>
      )}
    </>
  );
};

export const InfrastructureTab: FC<TabProps> = ({
  month,
  tableOf,
  onRetry,
}) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const load = tableOf(month);
  return (
    <>
      <MonthProblem load={load} onRetry={onRetry} />
      <CostGrid>
        {load.status !== 'error' && (
          <>
            <CostCard
              span={2}
              size="tall"
              title={t('databaseCost.admin.title')}
            >
              {load.status === 'ok' ? (
                <DatabaseContent table={load.value} />
              ) : (
                <CardSkeleton />
              )}
            </CostCard>
            <CostCard size="tall" title={t('adminCost.cluster.title')}>
              {load.status === 'ok' ? (
                <ClusterContent cluster={load.value.cluster} />
              ) : (
                <CardSkeleton />
              )}
            </CostCard>
          </>
        )}
        {/* Yesterday's cluster spend does not depend on the month, so it stays
            when the month's table fails. */}
        <GlobalClusterCostCard />
      </CostGrid>
      <MonthCoverage load={load} />
    </>
  );
};
