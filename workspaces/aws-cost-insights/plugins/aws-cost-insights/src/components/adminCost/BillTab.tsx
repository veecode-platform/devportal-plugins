import { FC, useState } from 'react';
import Box from '@material-ui/core/Box';
import FormControl from '@material-ui/core/FormControl';
import InputLabel from '@material-ui/core/InputLabel';
import MenuItem from '@material-ui/core/MenuItem';
import Select from '@material-ui/core/Select';
import Typography from '@material-ui/core/Typography';
import Alert from '@material-ui/lab/Alert';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import {
  CONTROL_WIDTH,
  CardSkeleton,
  CostCard,
  CostGrid,
  CostToolbar,
  CostValue,
  PeriodChoice,
  PeriodSelect,
  SectionError,
  sumAmounts,
} from '../costShared';
import { DailyChart } from '../awsBill/DailyChart';
import { DailyNote } from '../awsBill/DailyNote';
import { ServicesList } from '../awsBill/ServicesList';
import { billServices, dailyCosts } from '../awsBill/billModel';
import { TabProps } from './tabs';
import { BillScope, useBillDays, useBillScopes } from './useBill';

/** The scope as one value of the select, and back. */
const toValue = (scope: BillScope): string =>
  'id' in scope ? `${scope.kind}|${scope.id}` : scope.kind;

/** The account's bill by day and by service. It keeps its own period, which starts as the page's month. */
export const BillTab: FC<TabProps> = ({
  today,
  months,
  month,
  onMonthChange,
}) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const { groups, accounts, groupsFailed } = useBillScopes();
  const [scope, setScope] = useState<BillScope>({ kind: 'current' });
  const [otherPeriod, setOtherPeriod] = useState<PeriodChoice | null>(null);
  const period = otherPeriod ?? { kind: 'month', month };
  const { state, retry } = useBillDays(
    scope,
    period,
    today,
    t('adminCost.bill.total'),
  );

  const options: Array<{ scope: BillScope; label: string }> = [
    { scope: { kind: 'current' }, label: t('adminCost.bill.currentAccount') },
    ...groups.map(({ id, name }) => ({
      scope: { kind: 'group' as const, id },
      label: t('adminCost.bill.group' as any, { group: name || id }),
    })),
    ...(accounts.length > 0
      ? [
          {
            scope: { kind: 'organization' as const },
            label: t('adminCost.bill.organization'),
          },
        ]
      : []),
    ...accounts.map(({ id, name }) => ({
      scope: { kind: 'account' as const, id },
      label: name ? `${name} (${id})` : id,
    })),
  ];

  const days = state.status === 'ok' ? state.value : [];
  const empty = state.status === 'ok' && billServices(days).length === 0;
  const total =
    state.status === 'ok' && !empty ? sumAmounts(billServices(days)) : null;
  // A total the period does not give is a plain dash, not a line of the month.
  const totalFigure = total === null ? '—' : <CostValue value={total} />;

  return (
    <>
      <CostToolbar>
        <Box display="flex" alignItems="baseline" style={{ gap: 8 }}>
          <Typography variant="body2" color="textSecondary">
            {t('adminCost.bill.total')}
          </Typography>
          <Typography variant="h5" component="p">
            {state.status === 'loading' ? '…' : totalFigure}
          </Typography>
        </Box>
        <Box display="flex" flexWrap="wrap" style={{ gap: 12 }}>
          {options.length > 1 && (
            <FormControl
              variant="outlined"
              size="small"
              style={{ width: CONTROL_WIDTH }}
            >
              <InputLabel id="cost-account-label">
                {t('adminCost.bill.account')}
              </InputLabel>
              <Select
                labelId="cost-account-label"
                id="cost-account"
                label={t('adminCost.bill.account')}
                value={toValue(scope)}
                onChange={event => {
                  const chosen = options.find(
                    option => toValue(option.scope) === event.target.value,
                  );
                  if (chosen) setScope(chosen.scope);
                }}
              >
                {options.map(option => (
                  <MenuItem
                    key={toValue(option.scope)}
                    value={toValue(option.scope)}
                  >
                    {option.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          )}
          <PeriodSelect
            id="cost-bill-period"
            value={period}
            today={today}
            months={months}
            onChange={choice => {
              if (choice.kind === 'month') {
                setOtherPeriod(null);
                onMonthChange(choice.month);
              } else {
                setOtherPeriod(choice);
              }
            }}
          />
        </Box>
      </CostToolbar>

      {groupsFailed && (
        <Box mb={2}>
          <Alert severity="info">{t('adminCost.bill.groupsFailed')}</Alert>
        </Box>
      )}
      {state.status === 'error' && (
        <SectionError
          status={state.error.status}
          message={
            state.error.message
              ? t('adminCost.bill.error' as any, { error: state.error.message })
              : undefined
          }
          onRetry={retry}
        />
      )}
      {empty && <Alert severity="info">{t('adminCost.bill.noData')}</Alert>}
      {state.status !== 'error' && !empty && (
        <CostGrid>
          <CostCard span={2} size="tall" title={t('adminCost.daily.title')}>
            {state.status === 'loading' ? (
              <CardSkeleton />
            ) : (
              <>
                <DailyChart days={dailyCosts(days)} today={today} />
                <DailyNote days={days} today={today} />
              </>
            )}
          </CostCard>
          <CostCard size="tall" title={t('adminCost.bill.services')}>
            {state.status === 'loading' ? (
              <CardSkeleton />
            ) : (
              <ServicesList days={days} />
            )}
          </CostCard>
        </CostGrid>
      )}
    </>
  );
};
