import type {
  MeasureReading,
  MeasureUnit,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import {
  formatDateTime,
  formatDay,
  formatValue,
  readingDetailText,
  readingValueText,
} from './format';

describe('formatValue', () => {
  it.each<[number, MeasureUnit, string]>([
    [270, 'hours', '270 h'],
    [1.7, 'minutes', '1.7 min'],
    [19, 'count', '19'],
    [5, 'people', '5 people'],
    [1, 'people', '1 person'],
    [99.8, 'percent', '99.8%'],
    [141.61, 'usd', 'US$ 141.61'],
    [1234.5, 'usd', 'US$ 1,234.50'],
    [1234.56, 'hours', '1,234.6 h'],
  ])('formats %p in %s as %p', (value, unit, expected) => {
    expect(formatValue(value, unit)).toBe(expected);
  });
});

describe('readingValueText', () => {
  it('reads a day without data as No data, never as zero', () => {
    const reading: MeasureReading = {
      status: 'no-data',
      reason: 'Prometheus returned no samples',
    };
    expect(readingValueText(reading, 'count')).toBe('No data');
  });

  it('reads a failed read as Could not read', () => {
    const reading: MeasureReading = { status: 'error', message: 'timeout' };
    expect(readingValueText(reading, 'hours')).toBe('Could not read');
  });
});

describe('readingDetailText', () => {
  it('keeps the reason of a day without data', () => {
    const reading: MeasureReading = {
      status: 'no-data',
      reason: 'Prometheus returned no samples',
    };
    expect(readingDetailText(reading, 'count')).toBe(
      'No data (Prometheus returned no samples)',
    );
  });

  it('keeps the message of a failed read', () => {
    const reading: MeasureReading = { status: 'error', message: 'timeout' };
    expect(readingDetailText(reading, 'count')).toBe('Could not read: timeout');
  });
});

describe('formatDateTime', () => {
  it('shows the calendar date and time of an ISO instant', () => {
    expect(formatDateTime('2026-12-15T09:00:00Z')).toContain('2026');
  });
});

describe('formatDay', () => {
  it('shows the calendar day itself, whatever the time zone', () => {
    expect(formatDay('2026-09-17')).toBe(
      new Date(2026, 8, 17).toLocaleDateString(),
    );
  });
});
