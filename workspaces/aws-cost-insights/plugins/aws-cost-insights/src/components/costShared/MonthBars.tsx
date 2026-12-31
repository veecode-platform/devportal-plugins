import { FC } from 'react';
import ButtonBase from '@material-ui/core/ButtonBase';
import Typography from '@material-ui/core/Typography';
import { makeStyles } from '@material-ui/core/styles';
import Skeleton from '@material-ui/lab/Skeleton';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import {
  TABULAR_NUMS,
  formatMonth,
  formatMonthShort,
  formatUsd,
} from './format';

export interface MonthBar {
  month: string;
  state: 'loading' | 'ready' | 'none' | 'error';
  value: number | null;
  /** Said after the figure, such as that the month is incomplete. */
  note?: string;
  color: string;
}

const useStyles = makeStyles(
  {
    list: {
      display: 'flex',
      flex: '1 1 auto',
      gap: 4,
      minHeight: 160,
      margin: 0,
      padding: 0,
      listStyle: 'none',
    },
    month: { flex: '1 1 0', minWidth: 0, display: 'flex' },
    button: {
      display: 'flex',
      flexDirection: 'column' as const,
      alignItems: 'stretch',
      width: '100%',
      borderRadius: 4,
      '&:hover, &[aria-current=true]': {
        backgroundColor: 'rgba(128, 128, 128, 0.14)',
      },
    },
    plot: {
      flex: '1 1 auto',
      display: 'flex',
      flexDirection: 'column' as const,
      justifyContent: 'flex-end',
      alignItems: 'center',
    },
    bar: { width: '60%', maxWidth: 36, borderRadius: '3px 3px 0 0' },
    label: { padding: '4px 0' },
  },
  { name: 'CostInsightsMonthBars' },
);

// The figure over a narrow bar: cents only where they matter.
function shortUsd(value: number, locale: string): string {
  return value >= 100
    ? new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 0,
      }).format(value)
    : formatUsd(value, locale);
}

// Each month is a button with its figure, so the chart reads and works from
// the keyboard too. A month with no figure has a dash, never an empty bar.
export const MonthBars: FC<{
  bars: ReadonlyArray<MonthBar>;
  selected: string;
  onSelect: (month: string) => void;
}> = ({ bars, selected, onSelect }) => {
  const classes = useStyles();
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const locale = t('costShared.locale');
  const highest = Math.max(0, ...bars.map(bar => bar.value ?? 0));

  const describe = ({ state, value, note }: MonthBar): string => {
    if (state === 'loading') return t('costShared.loading');
    if (state === 'error') return t('appCost.historyError');
    if (state === 'none') return t('appCost.historyNoCost');
    return [
      value === null ? t('costShared.unmeasured') : formatUsd(value, locale),
      note,
    ]
      .filter(Boolean)
      .join(' · ');
  };

  return (
    <ul className={classes.list}>
      {bars.map(bar => {
        const text = `${formatMonth(bar.month, locale)}: ${describe(bar)}`;
        const drawn = bar.value !== null && bar.value > 0 && highest > 0;
        return (
          <li key={bar.month} className={classes.month}>
            <ButtonBase
              className={classes.button}
              aria-label={text}
              aria-current={bar.month === selected}
              title={text}
              onClick={() => onSelect(bar.month)}
            >
              <span className={classes.plot}>
                {bar.state === 'loading' ? (
                  <Skeleton variant="rect" width="60%" height="50%" />
                ) : (
                  <>
                    <Typography
                      variant="caption"
                      component="span"
                      noWrap
                      style={TABULAR_NUMS}
                    >
                      {bar.value === null ? '—' : shortUsd(bar.value, locale)}
                      {bar.note && '*'}
                    </Typography>
                    {drawn && (
                      <span
                        className={classes.bar}
                        style={{
                          height: `${((bar.value ?? 0) / highest) * 80}%`,
                          minHeight: 2,
                          background: bar.color,
                        }}
                      />
                    )}
                  </>
                )}
              </span>
              <Typography
                variant="caption"
                component="span"
                color="textSecondary"
                noWrap
                className={classes.label}
              >
                {formatMonthShort(bar.month, locale)}
              </Typography>
            </ButtonBase>
          </li>
        );
      })}
    </ul>
  );
};
