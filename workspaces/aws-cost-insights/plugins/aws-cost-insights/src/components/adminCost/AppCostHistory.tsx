import { FC, useState } from 'react';
import { Box, Button } from '@material-ui/core';
import Skeleton from '@material-ui/lab/Skeleton';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from 'recharts';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { formatUsd } from '../../api/CostPerAppClient';
import { formatMonth, useCostColors } from '../costShared';
import { AmountText } from './AmountText';
import {
  incompleteRowCount,
  linesLeftOut,
  measuredAssigned,
} from './appCostModel';
import { HistoryEntry, useCostHistory } from './useCostLoad';

type Props = {
  months: string[];
  onSelect: (month: string) => void;
};

// The chart is decorative: each month is also a button, so the values and
// the selection work from the keyboard.
export const AppCostHistory: FC<Props> = ({ months, onSelect }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const colors = useCostColors();
  const locale = t('costShared.locale');
  const [attempt, setAttempt] = useState(0);
  const entries = useCostHistory(months, attempt);
  const anyFailed = entries.some(entry => entry.load.status === 'error');

  const chart = entries.map(entry => {
    const table = entry.load.status === 'ok' ? entry.load.value : null;
    return {
      month: entry.month,
      label: formatMonth(entry.month, locale),
      assigned: table ? measuredAssigned(table.rows) : null,
      platform: table?.platform?.total ?? null,
      unassigned: table ? table.unassigned.total : null,
    };
  });

  const summary = (entry: HistoryEntry) => {
    if (entry.load.status === 'error') {
      return t('appCost.historyError');
    }
    if (entry.load.status !== 'ok') {
      return <Skeleton width={64} />;
    }
    const table = entry.load.value;
    const incomplete =
      incompleteRowCount(table.rows) > 0 || linesLeftOut(table.rows).length > 0;
    return (
      <>
        <AmountText value={measuredAssigned(table.rows)} />
        {incomplete && ` · ${t('appCost.historyIncomplete')}`}
      </>
    );
  };

  return (
    <>
      <Box aria-hidden="true" height={220} mb={2}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chart}
            margin={{ top: 8, right: 16, left: 8, bottom: 8 }}
          >
            <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
            <XAxis dataKey="label" tickLine={false} />
            <YAxis
              tickLine={false}
              tickFormatter={value => formatUsd(Number(value))}
            />
            <Bar
              dataKey="assigned"
              stackId="cost"
              fill={colors.group.running}
              onClick={(bar: { payload?: { month?: string } }) => {
                if (bar.payload?.month) onSelect(bar.payload.month);
              }}
            />
            <Bar dataKey="platform" stackId="cost" fill={colors.platform} />
            <Bar dataKey="unassigned" stackId="cost" fill={colors.unassigned} />
          </BarChart>
        </ResponsiveContainer>
      </Box>

      <Box
        component="ul"
        display="flex"
        flexWrap="wrap"
        style={{ gap: 8, listStyle: 'none', padding: 0, margin: 0 }}
      >
        {entries.map(entry => (
          <li key={entry.month}>
            <Button
              variant="outlined"
              size="small"
              onClick={() => onSelect(entry.month)}
            >
              {formatMonth(entry.month, locale)}: {summary(entry)}
            </Button>
          </li>
        ))}
      </Box>

      {anyFailed && (
        <Box mt={2}>
          <Button size="small" onClick={() => setAttempt(n => n + 1)}>
            {t('costShared.retry')}
          </Button>
        </Box>
      )}
    </>
  );
};
