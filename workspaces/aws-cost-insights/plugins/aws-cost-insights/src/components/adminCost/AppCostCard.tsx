import { FC, useState } from 'react';
import { Box, Card, CardContent, Typography } from '@material-ui/core';
import Alert from '@material-ui/lab/Alert';
import Skeleton from '@material-ui/lab/Skeleton';
import { ToggleButton, ToggleButtonGroup } from '@material-ui/lab';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import {
  CostPerAppSortKey,
  isOpenMonth,
  lastClosedMonth,
  recentMonths,
} from '../../api/CostPerAppClient';
import {
  CoverageNote,
  LINE_LABEL_KEYS,
  MonthSelect,
  OpenMonthChip,
  SectionError,
  previousMonth,
} from '../costShared';
import { AdminDatabaseServerCard } from '../database/AdminDatabaseServerCard';
import { AppCostHistory } from './AppCostHistory';
import { AppCostTable } from './AppCostTable';
import { AppCostTiles } from './AppCostTiles';
import { incompleteRowCount, linesLeftOut } from './appCostModel';
import { useCostTable } from './useCostLoad';

type View = 'month' | 'history';

// `today` is injected by tests; the page leaves it out and gets the real date.
export const AppCostCard: FC<{ today?: Date }> = ({ today: todayOverride }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const [today] = useState(() => todayOverride ?? new Date());
  const [month, setMonth] = useState(() => lastClosedMonth(today));
  const [sort, setSort] = useState<CostPerAppSortKey>('total');
  const [view, setView] = useState<View>('month');
  const [reloadKey, setReloadKey] = useState(0);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  // The open month first, then the six closed months before it.
  const months = recentMonths(today, 7);
  // The six closed months, oldest first, for the history view.
  const historyMonths = months.slice(1).reverse();
  const open = isOpenMonth(month, today);
  const before = previousMonth(month);

  const current = useCostTable(month, sort, reloadKey, true);
  // Changes are shown only against a closed month, so the previous month is
  // needed only when the selected month is closed.
  const previous = useCostTable(before, 'total', reloadKey, !open);

  const table = current.status === 'ok' ? current.value : null;
  const error = current.status === 'error' ? current.error : null;
  const incomplete = table ? incompleteRowCount(table.rows) : 0;
  const leftOut = table ? linesLeftOut(table.rows) : [];

  return (
    <Card variant="outlined">
      <CardContent>
        <Box
          display="flex"
          justifyContent="space-between"
          alignItems="center"
          flexWrap="wrap"
          mb={2}
          style={{ gap: 16 }}
        >
          <div>
            <Typography variant="h6">{t('adminCost.title')}</Typography>
            <Typography variant="body2" color="textSecondary">
              {t('adminCost.subtitle')}
            </Typography>
          </div>
          <Box
            display="flex"
            alignItems="center"
            flexWrap="wrap"
            style={{ gap: 16 }}
          >
            {open && <OpenMonthChip />}
            <MonthSelect
              id="admin-cost-month"
              months={months}
              value={month}
              today={today}
              onChange={setMonth}
            />
          </Box>
        </Box>

        <Box mb={3}>
          <ToggleButtonGroup
            exclusive
            size="small"
            value={view}
            onChange={(_, next: View | null) => {
              if (next) setView(next);
            }}
          >
            <ToggleButton value="month">{t('appCost.viewMonth')}</ToggleButton>
            <ToggleButton value="history">
              {t('appCost.viewHistory')}
            </ToggleButton>
          </ToggleButtonGroup>
        </Box>

        {view === 'month' ? (
          <>
            <AppCostTiles
              previousMonth={before}
              closed={!open}
              table={table}
              loading={current.status === 'loading'}
              previousBill={
                previous.status === 'ok' ? previous.value.bill : null
              }
              previousLoading={previous.status === 'loading'}
            />

            <CoverageNote
              coverage={table?.coverage}
              leftOut={
                leftOut.length > 0
                  ? t('adminCost.leftOut' as any, {
                      lines: leftOut
                        .map(key => t(LINE_LABEL_KEYS[key]))
                        .join(', '),
                    })
                  : null
              }
              style={{ marginBottom: 16 }}
            />

            {incomplete > 0 && (
              <Alert severity="warning" style={{ marginBottom: 16 }}>
                {incomplete === 1
                  ? t('adminCost.incompleteOne')
                  : t('adminCost.incompleteMany' as any, {
                      count: String(incomplete),
                    })}
              </Alert>
            )}

            {table && (
              <AppCostTable
                month={month}
                previousMonth={before}
                table={table}
                previous={previous}
                sort={sort}
                onSortChange={setSort}
                query={query}
                onQueryChange={setQuery}
                expanded={expanded}
                onToggleExpanded={app =>
                  setExpanded(prev => ({ ...prev, [app]: !prev[app] }))
                }
              />
            )}

            {table && <AdminDatabaseServerCard table={table} />}

            {current.status === 'loading' && (
              <Skeleton variant="rect" height={160} />
            )}

            {error && (
              <SectionError
                source={error.source}
                message={
                  error.message
                    ? t('adminCost.tableError' as any, { error: error.message })
                    : t('adminCost.tableErrorFallback')
                }
                onRetry={() => setReloadKey(key => key + 1)}
              />
            )}
          </>
        ) : (
          <AppCostHistory
            months={historyMonths}
            onSelect={selected => {
              setMonth(selected);
              setView('month');
            }}
          />
        )}
      </CardContent>
    </Card>
  );
};
