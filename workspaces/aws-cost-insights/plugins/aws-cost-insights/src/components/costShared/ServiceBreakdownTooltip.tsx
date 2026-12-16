import { FC } from 'react';
import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
import { useTheme } from '@material-ui/core/styles';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { formatUsd } from '../../api/CostPerAppClient';
import { TABULAR_NUMS, formatDay } from './format';
import {
  ServiceAmount,
  splitTopServices,
  sumAmounts,
  visibleServices,
} from './serviceBreakdown';

interface TooltipEntry {
  name?: string | number;
  dataKey?: string | number;
  value?: number | string | ReadonlyArray<number | string>;
}

export interface ServiceBreakdownTooltipProps {
  active?: boolean;
  label?: string | number;
  payload?: ReadonlyArray<TooltipEntry>;
  colorOf: (name: string) => string;
}

const Row: FC<{ color?: string; name: string; amount: number }> = ({
  color,
  name,
  amount,
}) => (
  <Box
    component="li"
    display="flex"
    alignItems="center"
    style={{ gap: 8, minWidth: 0 }}
  >
    <Box
      flexShrink={0}
      width={10}
      height={10}
      borderRadius={2}
      style={{ background: color ?? 'transparent' }}
    />
    <Typography
      variant="body2"
      noWrap
      title={name}
      style={{ flex: 1, minWidth: 0 }}
    >
      {name}
    </Typography>
    <Typography
      variant="body2"
      component="span"
      style={{ ...TABULAR_NUMS, flexShrink: 0, textAlign: 'right' }}
    >
      {formatUsd(amount)}
    </Typography>
  </Box>
);

// The hover tooltip of the daily breakdown charts. It lists the day's services,
// largest first, up to a fixed number of rows, then one row for the rest, so a
// day with many services stays readable inside the chart.
export const ServiceBreakdownTooltip: FC<ServiceBreakdownTooltipProps> = ({
  active,
  label,
  payload,
  colorOf,
}) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const theme = useTheme();
  if (!active || !payload || payload.length === 0) return null;

  const locale = t('costShared.locale');
  const items: ServiceAmount[] = payload.map(entry => ({
    name: String(entry.name ?? entry.dataKey ?? ''),
    amount: Number(entry.value ?? 0),
  }));
  const { shown, rest, restTotal } = splitTopServices(items);
  const dayTotal = sumAmounts(visibleServices(items));
  const otherName =
    rest.length === 1
      ? t('costShared.breakdown.otherOne')
      : t('costShared.breakdown.otherMany' as any, {
          count: String(rest.length),
        });

  return (
    <Box
      style={{
        maxWidth: 320,
        padding: theme.spacing(1, 1.5),
        borderRadius: 6,
        backgroundColor: theme.palette.background.paper,
        color: theme.palette.text.primary,
        border: `1px solid ${theme.palette.divider}`,
        boxShadow: theme.shadows[4],
      }}
    >
      <Typography variant="subtitle2" component="div">
        {formatDay(String(label ?? ''), locale)}
      </Typography>
      <Box
        display="flex"
        alignItems="baseline"
        justifyContent="space-between"
        style={{ gap: 8, marginBottom: 6 }}
      >
        <Typography variant="caption" color="textSecondary">
          {t('costShared.breakdown.dayTotal')}
        </Typography>
        <Typography
          variant="body2"
          component="span"
          style={{ ...TABULAR_NUMS, fontWeight: 700 }}
        >
          {formatUsd(dayTotal)}
        </Typography>
      </Box>
      <Box component="ul" m={0} p={0} style={{ listStyle: 'none' }}>
        {shown.map(service => (
          <Row
            key={service.name}
            color={colorOf(service.name)}
            name={service.name}
            amount={service.amount}
          />
        ))}
        {rest.length > 0 && <Row name={otherName} amount={restTotal} />}
      </Box>
    </Box>
  );
};
