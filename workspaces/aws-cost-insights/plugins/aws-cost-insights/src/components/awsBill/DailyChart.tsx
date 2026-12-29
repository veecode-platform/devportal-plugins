import { FC } from 'react';
import { useTheme } from '@material-ui/core/styles';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import {
  ChartArea,
  ServiceBreakdownTooltip,
  formatDayShort,
  useCostColors,
} from '../costShared';
import { DailyCost, isToday, shortServiceName } from './billModel';

const ServicesOfTheDay: FC<{
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: DailyCost }>;
}> = ({ active, payload }) => {
  const day = payload?.[0]?.payload;
  return (
    <ServiceBreakdownTooltip
      active={active && day !== undefined}
      label={day?.date}
      payload={day?.services.map(({ name, amount }) => ({
        name: shortServiceName(name),
        value: amount,
      }))}
    />
  );
};

/** One bar for each day, today's in gray. Pointing at a day lists its services. */
export const DailyChart: FC<{
  days: ReadonlyArray<DailyCost>;
  today: Date;
}> = ({ days, today }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const { palette, typography } = useTheme();
  const colors = useCostColors();
  const locale = t('costShared.locale');
  const tick = {
    fontFamily: typography.fontFamily,
    fontSize: 12,
    fill: palette.text.secondary,
  };
  const dollars = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  });

  return (
    <ChartArea label={t('adminCost.daily.title')}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={[...days]}
          margin={{ top: 8, right: 0, left: 0, bottom: 0 }}
        >
          <CartesianGrid vertical={false} stroke={palette.divider} />
          <XAxis
            dataKey="date"
            tick={tick}
            tickLine={false}
            axisLine={{ stroke: palette.divider }}
            tickFormatter={day => formatDayShort(String(day), locale)}
            interval="equidistantPreserveStart"
            minTickGap={16}
          />
          <YAxis
            width={56}
            tick={tick}
            tickLine={false}
            axisLine={false}
            tickCount={4}
            tickFormatter={value => dollars.format(Number(value))}
          />
          <Tooltip
            cursor={{ fill: palette.action.hover }}
            allowEscapeViewBox={{ x: false, y: true }}
            wrapperStyle={{ zIndex: 10, pointerEvents: 'none' }}
            content={<ServicesOfTheDay />}
          />
          <Bar
            dataKey="amount"
            radius={[3, 3, 0, 0]}
            maxBarSize={24}
            isAnimationActive={false}
          >
            {days.map(({ date }) => (
              <Cell
                key={date}
                fill={
                  isToday(date, today)
                    ? colors.unassigned
                    : colors.group.running
                }
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartArea>
  );
};
