import { FC, useMemo } from 'react';
import { CompoundEntityRef } from '@backstage/catalog-model';
import {
  Box,
  Button,
  Table,
  TableBody,
  TableCell,
  TableRow,
} from '@material-ui/core';
import Skeleton from '@material-ui/lab/Skeleton';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { AppCost, amountValue, formatUsd } from '../../api/CostPerAppClient';
import {
  COST_LINE_GROUPS,
  CostLineGroupKey,
  CostValue,
  GROUP_LABEL_KEYS,
  formatMonth,
  useCostColors,
} from '../costShared';
import { closedMonthsEndingAt, monthAxisLabel } from './months';
import { MonthState, useAppCostHistory } from './useAppCostData';

interface HistoryRow {
  month: string;
  state: MonthState;
  running?: number;
  data?: number;
  shared?: number;
}

// The sum of the measured lines in a group. A group with nothing measured has
// no segment, so it is not drawn as zero.
function groupSum(cost: AppCost, group: CostLineGroupKey): number | undefined {
  const keys = COST_LINE_GROUPS.find(entry => entry.key === group)?.lines ?? [];
  const measured = cost.lines
    .filter(line => keys.includes(line.key))
    .map(line => amountValue(line))
    .filter((value): value is number => value !== null);
  return measured.length > 0
    ? measured.reduce((sum, value) => sum + value, 0)
    : undefined;
}

function toRow(month: string, state: MonthState | undefined): HistoryRow {
  const settled = state ?? { status: 'loading' as const };
  if (settled.status !== 'ready') return { month, state: settled };
  return {
    month,
    state: settled,
    running: groupSum(settled.cost, 'running'),
    data: groupSum(settled.cost, 'data'),
    shared: groupSum(settled.cost, 'shared'),
  };
}

export const AppCostHistory: FC<{
  entityRef: CompoundEntityRef;
  app: string;
  lastClosed: string;
  onSelectMonth: (month: string) => void;
}> = ({ entityRef, app, lastClosed, onSelectMonth }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const locale = t('costShared.locale');
  const colors = useCostColors();
  const states = useAppCostHistory(entityRef, lastClosed);
  const rows = useMemo(
    () =>
      closedMonthsEndingAt(lastClosed, 6).map(month =>
        toRow(month, states[month]),
      ),
    [lastClosed, states],
  );
  const loading = rows.every(row => row.state.status === 'loading');

  const statusText = (row: HistoryRow): string | null => {
    if (row.state.status === 'no-cost') return t('appCost.historyNoCost');
    if (row.state.status === 'error') return t('appCost.historyError');
    return null;
  };

  const tooltipText = (row: HistoryRow): string | null => {
    if (row.state.status !== 'ready') return statusText(row);
    return row.state.cost.total === null
      ? t('appCost.historyIncomplete')
      : formatUsd(row.state.cost.total);
  };

  return (
    <Box>
      {loading ? (
        <Skeleton variant="rect" height={220} />
      ) : (
        <Box
          role="img"
          aria-label={t('appCost.historyChartLabel' as any, { app })}
        >
          <ResponsiveContainer width="100%" height={220}>
            <BarChart
              data={rows}
              margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              onClick={state => {
                if (state?.activeLabel)
                  onSelectMonth(String(state.activeLabel));
              }}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="month"
                tick={{ fontSize: 12 }}
                tickFormatter={month => monthAxisLabel(String(month), locale)}
              />
              <YAxis
                tick={{ fontSize: 12 }}
                width={72}
                tickFormatter={value => formatUsd(Number(value))}
              />
              <Tooltip
                content={({ active, label }) => {
                  const row = rows.find(entry => entry.month === label);
                  if (!active || !row || row.state.status === 'loading') {
                    return null;
                  }
                  return (
                    <Box
                      bgcolor="background.paper"
                      boxShadow={2}
                      borderRadius={4}
                      p={1}
                    >
                      <Box style={{ fontWeight: 600 }}>
                        {formatMonth(row.month, locale)}
                      </Box>
                      <Box>{tooltipText(row)}</Box>
                    </Box>
                  );
                }}
              />
              <Legend />
              <Bar
                dataKey="running"
                name={t(GROUP_LABEL_KEYS.running)}
                stackId="cost"
                fill={colors.group.running}
              />
              <Bar
                dataKey="data"
                name={t(GROUP_LABEL_KEYS.data)}
                stackId="cost"
                fill={colors.group.data}
              />
              <Bar
                dataKey="shared"
                name={t(GROUP_LABEL_KEYS.shared)}
                stackId="cost"
                fill={colors.group.shared}
              />
            </BarChart>
          </ResponsiveContainer>
        </Box>
      )}
      <Table size="small">
        <TableBody>
          {rows.map(row => (
            <TableRow key={row.month}>
              <TableCell>
                <Button
                  size="small"
                  color="primary"
                  onClick={() => onSelectMonth(row.month)}
                >
                  {formatMonth(row.month, locale)}
                </Button>
              </TableCell>
              <TableCell align="right">
                {row.state.status === 'loading' && <Skeleton width={64} />}
                {row.state.status === 'ready' &&
                  (row.state.cost.total === null ? (
                    <>
                      <CostValue value={null} />{' '}
                      <span>{t('appCost.historyIncomplete')}</span>
                    </>
                  ) : (
                    <CostValue value={row.state.cost.total} />
                  ))}
                {statusText(row) && <span>{statusText(row)}</span>}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  );
};
