import { FC } from 'react';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { isOpenMonth } from '../../api/CostPerAppClient';
import { CardSkeleton, CostCard, CostGrid, previousMonth } from '../costShared';
import { AppDetail } from './AppDetail';
import { AppsTable } from './AppsTable';
import { MonthCoverage, MonthProblem } from './MonthNotes';
import { sortRows } from './appCostModel';
import { TabProps } from './tabs';

export const AppsTab: FC<
  TabProps & {
    /** The app in the address, if there is one. */
    app: string | null;
    onAppChange: (app: string) => void;
  }
> = ({ today, month, tableOf, onRetry, app, onAppChange }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const load = tableOf(month);

  if (load.status !== 'ok') {
    return (
      <>
        <MonthProblem load={load} onRetry={onRetry} />
        {load.status === 'loading' && (
          <CostGrid>
            <CostCard span={2} size="tall" title={t('adminCost.title')}>
              <CardSkeleton />
            </CostCard>
            <CostCard size="tall" title={t('adminCost.details')}>
              <CardSkeleton />
            </CostCard>
          </CostGrid>
        )}
      </>
    );
  }

  const table = load.value;
  // An app of the address may have no cost in this month.
  const row =
    table.rows.find(candidate => candidate.app === app) ??
    sortRows(table.rows, 'total').at(0);

  return (
    <>
      <MonthProblem load={load} onRetry={onRetry} />
      <CostGrid>
        <AppsTable
          span={row ? 2 : 3}
          table={table}
          month={month}
          selected={row?.app}
          onSelect={onAppChange}
        />
        {row && (
          <CostCard size="tall" title={row.app}>
            <AppDetail
              row={row}
              bill={table.bill}
              month={month}
              previous={
                isOpenMonth(month, today) ? null : tableOf(previousMonth(month))
              }
            />
          </CostCard>
        )}
      </CostGrid>
      <MonthCoverage load={load} />
    </>
  );
};
