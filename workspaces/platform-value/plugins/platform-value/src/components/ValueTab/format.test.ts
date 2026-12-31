import { mockApis } from '@backstage/test-utils';
import type {
  MeasureReading,
  MeasureUnit,
  NoDataReason,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import {
  platformValueTranslationRef,
  type ValueTranslate,
} from '../../translations';
import { ptMessages } from '../../translations/pt';
import { createValueFormat, type ValueFormat } from './format';

type Language = 'en' | 'pt';

function translatorFor(language: Language): ValueTranslate {
  if (language === 'en') {
    const snapshot = mockApis
      .translation()
      .getTranslation(platformValueTranslationRef);
    if (!snapshot.ready) throw new Error('translation not ready');
    return snapshot.t;
  }
  // The app's translation API is not exported to plugins, so the Portuguese
  // messages are read directly and their placeholders filled in here.
  const messages: Record<string, string> = ptMessages;
  const translate = (
    key: string,
    values: Record<string, string | number> = {},
  ): string => {
    const message = messages[key];
    if (message === undefined) {
      throw new Error(`No Portuguese message for ${key}`);
    }
    return message.replace(/\{\{(\w+)\}\}/g, (_match, name: string) =>
      String(values[name]),
    );
  };
  return translate as unknown as ValueTranslate;
}

const formatIn: Record<Language, ValueFormat> = {
  en: createValueFormat(translatorFor('en')),
  pt: createValueFormat(translatorFor('pt')),
};

describe('ValueFormat.quantity', () => {
  it.each<[number, MeasureUnit, string, string]>([
    [270, 'hours', '270 h', '270 h'],
    [2.4, 'minutes', '2.4 min', '2,4 min'],
    [24, 'count', '24', '24'],
    [8, 'people', '8 people', '8 pessoas'],
    [1, 'people', '1 person', '1 pessoa'],
    [98.5, 'percent', '98.5%', '98,5%'],
    [120.25, 'usd', 'US$ 120.25', 'US$ 120,25'],
    [1234.5, 'usd', 'US$ 1,234.50', 'US$ 1.234,50'],
    [1234.56, 'hours', '1,234.6 h', '1.234,6 h'],
  ])('formats %p in %s', (value, unit, englishText, portugueseText) => {
    expect(formatIn.en.quantity(value, unit)).toBe(englishText);
    expect(formatIn.pt.quantity(value, unit)).toBe(portugueseText);
  });
});

describe('ValueFormat.reading', () => {
  it('shows an ok value with its unit', () => {
    const reading: MeasureReading = { status: 'ok', value: 270 };
    expect(formatIn.en.reading(reading, 'hours')).toBe('270 h');
    expect(formatIn.pt.reading(reading, 'hours')).toBe('270 h');
  });

  it('shows an ok value that counts part of a whole as x of y', () => {
    const reading: MeasureReading = { status: 'ok', value: 19, outOf: 20 };
    expect(formatIn.en.reading(reading, 'count')).toBe('19 of 20');
    expect(formatIn.pt.reading(reading, 'count')).toBe('19 de 20');
  });

  it.each<[NoDataReason, string, string]>([
    ['not-collected', 'Not collected', 'Sem coleta'],
    ['source-not-configured', 'Source not connected', 'Fonte não conectada'],
    ['no-runs', 'No runs', 'Sem execuções'],
    ['no-estimate', 'No estimate', 'Sem estimativa'],
    ['empty-result', 'No value returned', 'Sem valor retornado'],
  ])(
    'shows the %s reason as the value, never zero',
    (reason, englishText, portugueseText) => {
      const reading: MeasureReading = { status: 'no-data', reason };
      expect(formatIn.en.reading(reading, 'hours')).toBe(englishText);
      expect(formatIn.pt.reading(reading, 'hours')).toBe(portugueseText);
    },
  );

  it('shows a failed read as Could not read, without the source message', () => {
    const reading: MeasureReading = { status: 'error', message: 'timeout' };
    expect(formatIn.en.reading(reading, 'hours')).toBe('Could not read');
    expect(formatIn.pt.reading(reading, 'hours')).toBe('Não foi possível ler');
  });
});

describe('ValueFormat.day', () => {
  it('shows a calendar day as a short day and month in English and as dd/mm in Portuguese', () => {
    expect(formatIn.en.day('2026-08-17')).toBe('17 Aug');
    expect(formatIn.pt.day('2026-08-17')).toBe('17/08');
  });

  it('keeps the calendar day at the start of a month', () => {
    expect(formatIn.en.day('2026-12-01')).toBe('1 Dec');
    expect(formatIn.pt.day('2026-12-01')).toBe('01/12');
  });
});

describe('ValueFormat.dateTime', () => {
  it('shows the date and time of an instant in the reader time zone', () => {
    const instant = new Date(2026, 11, 15, 9, 5).toISOString();
    expect(formatIn.en.dateTime(instant)).toBe('15 Dec 2026, 09:05');
    expect(formatIn.pt.dateTime(instant)).toBe('15 de dez. de 2026, 09:05');
  });
});

describe('ValueFormat.quantity for an amount in a configured currency', () => {
  it.each<[number, string, string, string]>([
    [1234.5, 'BRL', 'R$1,234.50', 'R$\u00a01.234,50'],
    [1234.5, 'EUR', '\u20ac1,234.50', '\u20ac\u00a01.234,50'],
    [1234, 'JPY', '\u00a51,234', 'JP\u00a5\u00a01.234'],
  ])(
    'writes %p %s with the symbol and the decimals of the currency',
    (value, currency, englishText, portugueseText) => {
      expect(formatIn.en.quantity(value, { currency })).toBe(englishText);
      expect(formatIn.pt.quantity(value, { currency })).toBe(portugueseText);
    },
  );
});
