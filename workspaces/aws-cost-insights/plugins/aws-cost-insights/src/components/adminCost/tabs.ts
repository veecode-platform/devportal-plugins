import { CostPerAppTable } from '../../api/CostPerAppClient';
import { Load } from '../costShared';

export const TABS = ['overview', 'apps', 'infrastructure', 'bill'] as const;
export type TabId = (typeof TABS)[number];

/** What the page gives each tab: the month in view, its table, and the way to the other tabs. */
export interface TabProps {
  today: Date;
  /** The open month first, then the closed ones. */
  months: string[];
  month: string;
  onMonthChange: (month: string) => void;
  tableOf: (month: string) => Load<CostPerAppTable>;
  onRetry: () => void;
  onOpen: (tab: TabId, app?: string) => void;
}
