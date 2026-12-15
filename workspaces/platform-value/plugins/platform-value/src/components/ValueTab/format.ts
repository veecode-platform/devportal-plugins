import type {
  MeasureReading,
  MeasureUnit,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { assertNever } from './exhaustive';

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const usd = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const FORMATTERS: Record<MeasureUnit, (value: number) => string> = {
  hours: value => `${number.format(value)} h`,
  minutes: value => `${number.format(value)} min`,
  count: value => number.format(value),
  people: value =>
    value === 1 ? '1 person' : `${number.format(value)} people`,
  percent: value => `${number.format(value)}%`,
  usd: value => `US$ ${usd.format(value)}`,
};

export function formatValue(value: number, unit: MeasureUnit): string {
  return FORMATTERS[unit](value);
}

export function formatDateTime(isoTime: string): string {
  return new Date(isoTime).toLocaleString();
}

/** A calendar day, YYYY-MM-DD, in the reader's date format. */
export function formatDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date).toLocaleDateString();
}

export function readingValueText(
  reading: MeasureReading,
  unit: MeasureUnit,
): string {
  switch (reading.status) {
    case 'ok':
      return formatValue(reading.value, unit);
    case 'no-data':
      return 'No data';
    case 'error':
      return 'Could not read';
    default:
      return assertNever(reading);
  }
}

export function readingDetailText(
  reading: MeasureReading,
  unit: MeasureUnit,
): string {
  switch (reading.status) {
    case 'ok':
      return formatValue(reading.value, unit);
    case 'no-data':
      return `No data (${reading.reason})`;
    case 'error':
      return `Could not read: ${reading.message}`;
    default:
      return assertNever(reading);
  }
}
