import { useMemo } from 'react';
import type {
  MeasureReading,
  MeasureUnit,
  NoDataReason,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { useValueTranslation, type ValueTranslate } from '../../translations';
import { assertNever } from './exhaustive';

export interface ValueFormat {
  quantity(value: number, unit: MeasureUnit): string;
  reading(reading: MeasureReading, unit: MeasureUnit): string;
  day(day: string): string;
  /** An ISO instant in the reader's time zone, with date and time. */
  dateTime(isoTime: string): string;
}

const NO_DATA_KEYS = {
  'not-collected': 'noData.notCollected',
  'source-not-configured': 'noData.sourceNotConfigured',
  'no-runs': 'noData.noRuns',
  'no-estimate': 'noData.noEstimate',
  'empty-result': 'noData.emptyResult',
} as const satisfies Record<NoDataReason, string>;

export function createValueFormat(t: ValueTranslate): ValueFormat {
  const numberLocale = t('format.numberLocale');
  const dateLocale = t('format.dateLocale');
  const number = new Intl.NumberFormat(numberLocale, {
    maximumFractionDigits: 1,
  });
  const dollars = new Intl.NumberFormat(numberLocale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  // Portuguese abbreviated months end in a dot, which runs into the full stop
  // of a sentence that quotes a day, so Portuguese writes the day as dd/mm.
  const dayAndMonth = new Intl.DateTimeFormat(
    dateLocale,
    dateLocale.startsWith('en')
      ? { day: 'numeric', month: 'short' }
      : { day: '2-digit', month: '2-digit' },
  );
  const dateAndTime = new Intl.DateTimeFormat(dateLocale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const quantity = (value: number, unit: MeasureUnit): string => {
    if (typeof unit === 'object') {
      return new Intl.NumberFormat(numberLocale, {
        style: 'currency',
        currency: unit.currency,
      }).format(value);
    }
    switch (unit) {
      case 'hours':
        return t('values.hours', { value: number.format(value) });
      case 'minutes':
        return t('values.minutes', { value: number.format(value) });
      case 'count':
        return number.format(value);
      case 'people':
        return value === 1
          ? t('values.onePerson')
          : t('values.people', { value: number.format(value) });
      case 'percent':
        return t('values.percent', { value: number.format(value) });
      case 'usd':
        return t('values.dollars', { value: dollars.format(value) });
      default:
        return assertNever(unit);
    }
  };

  const reading = (value: MeasureReading, unit: MeasureUnit): string => {
    switch (value.status) {
      case 'ok':
        return value.outOf === undefined
          ? quantity(value.value, unit)
          : t('values.outOf', {
              value: number.format(value.value),
              outOf: number.format(value.outOf),
            });
      case 'no-data':
        return t(NO_DATA_KEYS[value.reason]);
      case 'error':
        return t('values.couldNotRead');
      default:
        return assertNever(value);
    }
  };

  return {
    quantity,
    reading,
    day(day: string): string {
      // Built from the parts so the day is the calendar day in any time zone.
      const [year, month, date] = day.split('-').map(Number);
      return dayAndMonth.format(new Date(year, month - 1, date));
    },
    dateTime(isoTime: string): string {
      return dateAndTime.format(new Date(isoTime));
    },
  };
}

export function useValueFormat(): ValueFormat {
  const t = useValueTranslation();
  return useMemo(() => createValueFormat(t), [t]);
}
