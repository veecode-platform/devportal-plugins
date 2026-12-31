import { FC, ReactNode } from 'react';
import Box from '@material-ui/core/Box';
import Button from '@material-ui/core/Button';
import Typography from '@material-ui/core/Typography';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import {
  CostPerAppTable,
  DatabaseServer,
  isOpenMonth,
} from '../../api/CostPerAppClient';
import {
  BarList,
  CardSkeleton,
  CostCard,
  CostGrid,
  CostValue,
  DeltaValue,
  FigureHelp,
  Load,
  MonthBar,
  MonthBars,
  SectionError,
  ShareLegend,
  SplitBar,
  SplitPart,
  Swatch,
  formatShare,
  monthPhrase,
  previousMonth,
  useCostColors,
} from '../costShared';
import { DailyChart } from '../awsBill/DailyChart';
import { DailyNote } from '../awsBill/DailyNote';
import { MonthCoverage, MonthProblem } from './MonthNotes';
import {
  billSplit,
  columnTotal,
  shareOf,
  sortRows,
  topRows,
} from './appCostModel';
import { dailyCosts } from '../awsBill/billModel';
import { TabProps } from './tabs';
import { useBillDays } from './useBill';
import {
  Idle,
  UsageFigures,
  databaseIdle,
  useClusterIdle,
} from './UsageFigures';
import { useClusterParts, useDatabaseParts } from './useUsageParts';

const CardLink: FC<{ onClick: () => void; children: ReactNode }> = ({
  onClick,
  children,
}) => (
  <Button
    size="small"
    color="primary"
    onClick={onClick}
    // Its text ends where the card's content does.
    style={{ paddingLeft: 0, paddingRight: 0, minWidth: 0 }}
  >
    {children}
  </Button>
);

// The reason is said once, over the cards.
const NotLoaded: FC = () => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  return (
    <Typography variant="body2" color="textSecondary">
      {t('appCost.historyError')}
    </Typography>
  );
};

/** Fills the card with the table's content, its waiting state, or that it failed. */
function whenLoaded(
  load: Load<CostPerAppTable>,
  render: (table: CostPerAppTable) => ReactNode,
): ReactNode {
  if (load.status === 'loading') return <CardSkeleton />;
  return load.status === 'ok' ? render(load.value) : <NotLoaded />;
}

const BillCard: FC<Pick<TabProps, 'month' | 'today' | 'tableOf'>> = ({
  month,
  today,
  tableOf,
}) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const colors = useCostColors();
  const locale = t('costShared.locale');
  const before = previousMonth(month);
  const previous = tableOf(before);

  return (
    <CostCard
      span={3}
      title={t('adminCost.split.title' as any, {
        month: monthPhrase(month, locale),
      })}
    >
      {whenLoaded(tableOf(month), table => {
        const split = billSplit(table);
        const parts: Array<SplitPart & { hint: string; help?: string }> = [
          {
            key: 'apps',
            label: t('adminCost.split.apps'),
            value: split.apps,
            color: colors.group.running,
            hint:
              table.rows.length === 1
                ? t('adminCost.split.appsOne')
                : t('adminCost.split.appsMany' as any, {
                    count: String(table.rows.length),
                  }),
          },
          // Older backends send no platform figure.
          ...(table.platform
            ? [
                {
                  key: 'platform',
                  label: t('adminCost.platform'),
                  value: split.platform,
                  color: colors.platform,
                  hint: t('adminCost.split.platformHint'),
                  help: t('adminCost.platformHelp'),
                },
              ]
            : []),
          ...(split.idleDatabase !== null
            ? [
                {
                  key: 'idleDatabase',
                  label: t('adminCost.split.idleDatabase'),
                  value: split.idleDatabase,
                  color: colors.idle,
                  hint: t('adminCost.unassigned'),
                },
              ]
            : []),
          {
            key: 'other',
            label: t('adminCost.split.other'),
            value: split.other,
            color: colors.unassigned,
            hint: t('adminCost.unassigned'),
            help: t('adminCost.split.otherHelp'),
          },
        ];
        return (
          <Box
            display="flex"
            flexWrap="wrap"
            alignItems="center"
            flex="1 1 auto"
            style={{ gap: '16px 32px' }}
          >
            <Box flex="1 1 220px">
              <Typography variant="h4" component="p">
                <CostValue value={table.bill} />
              </Typography>
              {!isOpenMonth(month, today) && previous.status !== 'loading' && (
                <DeltaValue
                  current={table.bill}
                  previous={
                    previous.status === 'ok' ? previous.value.bill : null
                  }
                  previousMonth={before}
                />
              )}
            </Box>
            <Box flex="3 1 520px" minWidth={0}>
              <SplitBar
                label={t('adminCost.split.barLabel')}
                parts={parts}
                unit="usd"
                height={20}
              />
              <Box
                mt={1.5}
                display="grid"
                gridGap={12}
                gridTemplateColumns="repeat(auto-fit, minmax(150px, 1fr))"
              >
                {parts.map(part => {
                  const share = shareOf(part.value, table.bill);
                  return (
                    <div key={part.key}>
                      <Box display="flex" alignItems="center" height={24}>
                        <Swatch color={part.color} />
                        <Typography
                          variant="body2"
                          noWrap
                          style={{ marginLeft: 6 }}
                        >
                          {part.label}
                        </Typography>
                        {part.help && (
                          <FigureHelp label={part.label} help={part.help} />
                        )}
                      </Box>
                      <Typography variant="body2" component="div">
                        <CostValue value={part.value} bold />
                        {share !== null && (
                          <Typography
                            variant="body2"
                            component="span"
                            color="textSecondary"
                          >
                            {' '}
                            {formatShare(share, locale)}
                          </Typography>
                        )}
                      </Typography>
                      <Typography variant="body2" color="textSecondary">
                        {part.hint}
                      </Typography>
                    </div>
                  );
                })}
              </Box>
            </Box>
          </Box>
        );
      })}
    </CostCard>
  );
};

const TopAppsCard: FC<Pick<TabProps, 'month' | 'tableOf' | 'onOpen'>> = ({
  month,
  tableOf,
  onOpen,
}) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const colors = useCostColors();
  const locale = t('costShared.locale');
  const load = tableOf(month);
  const count = load.status === 'ok' ? load.value.rows.length : 0;
  return (
    <CostCard
      span={2}
      size="large"
      title={t('adminCost.topApps')}
      action={
        count > 0 && (
          <CardLink onClick={() => onOpen('apps')}>
            {t('adminCost.seeAll' as any, { count: String(count) })}
          </CardLink>
        )
      }
    >
      {whenLoaded(load, table => {
        if (table.rows.length === 0) {
          return (
            <Typography variant="body2" color="textSecondary">
              {t('adminCost.noRows' as any, {
                month: monthPhrase(month, locale),
              })}
            </Typography>
          );
        }
        const { top, rest } = topRows(sortRows(table.rows, 'total'));
        return (
          <BarList
            label={t('adminCost.topApps')}
            color={colors.group.running}
            items={[
              ...top.map(row => ({
                key: row.app,
                name: row.app,
                value: row.total,
                onClick: () => onOpen('apps', row.app),
              })),
              ...(rest.length > 0
                ? [
                    {
                      key: '',
                      name: t('adminCost.otherApps' as any, {
                        count: String(rest.length),
                      }),
                      value: columnTotal(rest, 'total'),
                      bar: false,
                      onClick: () => onOpen('apps'),
                    },
                  ]
                : []),
            ]}
            renderValue={value => <CostValue value={value} bold />}
          />
        );
      })}
    </CostCard>
  );
};

const UsageSummary: FC<{
  hint: string;
  cost: number | null;
  idle: Idle | null;
  parts: SplitPart[];
  barLabel: string;
  caption?: string;
  missing: string;
}> = ({ hint, cost, idle, parts, barLabel, caption, missing }) => (
  <>
    <UsageFigures hint={hint} total={cost} idle={idle} />
    {parts.length > 0 ? (
      <>
        <SplitBar label={barLabel} parts={parts} unit="share" />
        <ShareLegend parts={parts.filter(({ key }) => key !== 'idle')} />
        {caption && (
          <Box mt={1}>
            <Typography variant="body2" color="textSecondary">
              {caption}
            </Typography>
          </Box>
        )}
      </>
    ) : (
      <Typography variant="body2" color="textSecondary">
        {missing}
      </Typography>
    )}
  </>
);

const ClusterSummary: FC<{ table: CostPerAppTable }> = ({ table }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const { cluster } = table;
  const parts = useClusterParts(cluster?.usage ?? null);
  const idle = useClusterIdle(cluster);
  return (
    <UsageSummary
      idle={idle}
      hint={t('adminCost.cluster.hint')}
      cost={cluster ? cluster.machines + cluster.controlPlane : null}
      parts={parts}
      barLabel={t('adminCost.cluster.barLabel')}
      missing={t('adminCost.cluster.notMeasured')}
    />
  );
};

const DatabaseSummary: FC<{ server: DatabaseServer | null }> = ({ server }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const parts = useDatabaseParts(server);
  return (
    <UsageSummary
      idle={server && databaseIdle(server)}
      hint={t('databaseCost.admin.hint')}
      cost={server ? server.instanceCost + server.dataCost : null}
      parts={parts}
      barLabel={t('databaseCost.admin.barLabel')}
      caption={t('databaseCost.admin.barCaption')}
      missing={t('databaseCost.admin.notMeasured')}
    />
  );
};

const DailyCard: FC<Pick<TabProps, 'month' | 'today' | 'onOpen'>> = ({
  month,
  today,
  onOpen,
}) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const { state, retry } = useBillDays(
    { kind: 'current' },
    { kind: 'month', month },
    today,
    t('adminCost.bill.total'),
  );
  return (
    <CostCard
      span={2}
      size="medium"
      title={t('adminCost.daily.title')}
      action={
        <CardLink onClick={() => onOpen('bill')}>
          {t('adminCost.daily.byService')}
        </CardLink>
      }
    >
      {state.status === 'loading' && <CardSkeleton />}
      {state.status === 'error' && (
        <SectionError
          source={state.error.source}
          status={state.error.status}
          onRetry={retry}
        />
      )}
      {state.status === 'ok' && (
        <>
          <DailyChart days={dailyCosts(state.value)} today={today} />
          <DailyNote days={state.value} today={today} />
        </>
      )}
    </CostCard>
  );
};

const HistoryCard: FC<
  Pick<TabProps, 'month' | 'months' | 'today' | 'tableOf' | 'onMonthChange'>
> = ({ month, months, today, tableOf, onMonthChange }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const colors = useCostColors();
  const bars = historyMonths(months).map((entry): MonthBar => {
    const load = tableOf(entry);
    const open = isOpenMonth(entry, today);
    return {
      month: entry,
      state: load.status === 'ok' ? 'ready' : load.status,
      value: load.status === 'ok' ? load.value.bill : null,
      color: open ? colors.unassigned : colors.group.running,
    };
  });
  return (
    <CostCard size="medium" title={t('adminCost.history.title')}>
      <MonthBars bars={bars} selected={month} onSelect={onMonthChange} />
      <Typography
        variant="body2"
        color="textSecondary"
        style={{ marginTop: 8 }}
      >
        {t('adminCost.history.openMonth')}
      </Typography>
    </CostCard>
  );
};

/** The last six months, oldest first, the open one included. */
export function historyMonths(months: ReadonlyArray<string>): string[] {
  return months.slice(0, 6).reverse();
}

export const OverviewTab: FC<TabProps> = props => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const { month, tableOf, onRetry, onOpen } = props;
  const load = tableOf(month);
  const details = (
    <CardLink onClick={() => onOpen('infrastructure')}>
      {t('adminCost.details')}
    </CardLink>
  );
  return (
    <>
      <MonthProblem load={load} onRetry={onRetry} />
      <CostGrid>
        <BillCard {...props} />
        <TopAppsCard {...props} />
        <CostCard title={t('adminCost.cluster.title')} action={details}>
          {whenLoaded(load, table => (
            <ClusterSummary table={table} />
          ))}
        </CostCard>
        <CostCard title={t('databaseCost.admin.title')} action={details}>
          {whenLoaded(load, table => (
            <DatabaseSummary server={table.databaseServer} />
          ))}
        </CostCard>
        <DailyCard {...props} />
        <HistoryCard {...props} />
      </CostGrid>
      <MonthCoverage load={load} />
    </>
  );
};
