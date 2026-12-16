import type {
  Comparison,
  ComparisonGap,
  MeasureUnit,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import type { ValueTranslate } from '../../translations';
import type { ValueFormat } from './format';

const GAP_KEYS = {
  'current-incomplete': 'comparison.currentIncomplete',
  'previous-incomplete': 'comparison.previousIncomplete',
  'no-value': 'comparison.noValue',
} as const satisfies Record<ComparisonGap, string>;

function directionKey(
  delta: number,
): 'comparison.rising' | 'comparison.falling' | 'comparison.level' {
  if (delta > 0) {
    return 'comparison.rising';
  }
  if (delta < 0) {
    return 'comparison.falling';
  }
  return 'comparison.level';
}

export interface ComparisonText {
  change: string;
  details: string[];
}

export function describeComparison(
  comparison: Comparison,
  unit: MeasureUnit,
  t: ValueTranslate,
  fmt: ValueFormat,
): ComparisonText {
  const windows = t('comparison.windows', {
    currentFrom: fmt.day(comparison.current.from),
    currentTo: fmt.day(comparison.current.to),
    previousFrom: fmt.day(comparison.previous.from),
    previousTo: fmt.day(comparison.previous.to),
  });

  if (comparison.status === 'unavailable') {
    return {
      change: t('comparison.unavailable'),
      details: [windows, t(GAP_KEYS[comparison.reason])],
    };
  }

  const amount =
    comparison.ratio === undefined
      ? fmt.quantity(Math.abs(comparison.delta), unit)
      : fmt.quantity(Math.abs(comparison.ratio) * 100, 'percent');
  return {
    change: t('comparison.withSuffix', {
      change: t(directionKey(comparison.delta), { value: amount }),
      suffix: t('comparison.suffix'),
    }),
    details: [windows],
  };
}
