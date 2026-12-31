import { FC, useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Content, Header, HeaderTabs, Page } from '@backstage/core-components';
import Typography from '@material-ui/core/Typography';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../translations';
import {
  isOpenMonth,
  lastClosedMonth,
  recentMonths,
} from '../api/CostPerAppClient';
import { CostToolbar, MonthSelect, previousMonth } from './costShared';
import { AppsTab } from './adminCost/AppsTab';
import { BillTab } from './adminCost/BillTab';
import { InfrastructureTab } from './adminCost/InfrastructureTab';
import { OverviewTab, historyMonths } from './adminCost/OverviewTab';
import { TABS, TabId, TabProps } from './adminCost/tabs';
import { useMonthTables } from './adminCost/useMonthTables';

const TAB_LABEL_KEYS = {
  overview: 'globalPage.tabs.overview',
  apps: 'globalPage.tabs.apps',
  infrastructure: 'globalPage.tabs.infrastructure',
  bill: 'globalPage.tabs.bill',
} as const;

/** The months each tab reads. The history is asked for only where it is drawn. */
function monthsRead(tab: TabId, month: string, today: Date, months: string[]) {
  if (tab === 'bill') return [];
  const before = isOpenMonth(month, today) ? [] : [previousMonth(month)];
  switch (tab) {
    case 'overview':
      return [...new Set([month, ...before, ...historyMonths(months)])];
    case 'apps':
      return [month, ...before];
    default:
      return [month];
  }
}

// The tab, the month and the app are in the address, so a view can be linked
// and the browser's back button works. `today` is injected by tests.
export const CleanCostInsightsPage: FC<{ today?: Date }> = ({
  today: todayOverride,
}) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const [params, setParams] = useSearchParams();
  const [today] = useState(() => todayOverride ?? new Date());
  const months = useMemo(() => recentMonths(today, 7), [today]);

  const tab = TABS.find(id => id === params.get('tab')) ?? 'overview';
  const month =
    months.find(offered => offered === params.get('month')) ??
    lastClosedMonth(today);

  const change = useCallback(
    (values: Partial<Record<'tab' | 'month' | 'app', string>>) =>
      setParams(current => {
        const next = new URLSearchParams(current);
        Object.entries(values).forEach(([key, value]) => next.set(key, value));
        return next;
      }),
    [setParams],
  );

  const { valueOf: tableOf, retry } = useMonthTables(
    monthsRead(tab, month, today, months),
  );
  const tabProps: TabProps = {
    today,
    months,
    month,
    onMonthChange: next => change({ month: next }),
    tableOf,
    onRetry: retry,
    onOpen: (next, app) => change(app ? { tab: next, app } : { tab: next }),
  };

  return (
    <Page themeId="tool">
      <Header title={t('globalPage.title')} />
      <HeaderTabs
        tabs={TABS.map(id => ({ id, label: t(TAB_LABEL_KEYS[id]) }))}
        selectedIndex={TABS.indexOf(tab)}
        onChange={index => change({ tab: TABS[index] })}
      />
      <Content>
        {tab !== 'bill' && (
          <CostToolbar>
            <Typography variant="body2" color="textSecondary">
              {isOpenMonth(month, today) && t('costShared.openMonth')}
            </Typography>
            <MonthSelect
              id="admin-cost-month"
              months={months}
              value={month}
              today={today}
              onChange={next => change({ month: next })}
            />
          </CostToolbar>
        )}
        {tab === 'overview' && <OverviewTab {...tabProps} />}
        {tab === 'apps' && (
          <AppsTab
            {...tabProps}
            app={params.get('app')}
            onAppChange={app => change({ app })}
          />
        )}
        {tab === 'infrastructure' && <InfrastructureTab {...tabProps} />}
        {tab === 'bill' && <BillTab {...tabProps} />}
      </Content>
    </Page>
  );
};
