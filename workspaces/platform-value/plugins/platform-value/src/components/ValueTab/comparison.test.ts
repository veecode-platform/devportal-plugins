import { mockApis } from '@backstage/test-utils';
import type {
  Comparison,
  ComparisonGap,
  MeasureUnit,
  Period,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import {
  platformValueTranslationRef,
  type ValueTranslate,
} from '../../translations';
import { ptMessages } from '../../translations/pt';
import { describeComparison } from './comparison';
import { createValueFormat } from './format';

type Language = 'en' | 'pt';

function translatorFor(language: Language): ValueTranslate {
  if (language === 'en') {
    return mockApis.translation().getTranslation(platformValueTranslationRef).t;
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

function describeIn(
  language: Language,
  comparison: Comparison,
  unit: MeasureUnit,
) {
  const t = translatorFor(language);
  return describeComparison(comparison, unit, t, createValueFormat(t));
}

const current: Period = { from: '2026-11-18', to: '2026-12-14' };
const previous: Period = { from: '2026-10-22', to: '2026-11-17' };

const windowsLine: Record<Language, string> = {
  en: '18 Nov to 14 Dec against 22 Oct to 17 Nov. Today is left out because it is still running.',
  pt: '18/11 a 14/12 contra 22/10 a 17/11. Hoje fica de fora porque ainda está em andamento.',
};

describe('describeComparison', () => {
  it.each<[string, Comparison, MeasureUnit, string, string]>([
    [
      'a rise with a ratio',
      {
        status: 'ok',
        current,
        previous,
        currentValue: 137,
        previousValue: 100,
        delta: 37,
        ratio: 0.37,
      },
      'hours',
      '↑ 37% vs previous period',
      '↑ 37% vs. período anterior',
    ],
    [
      'a fall with a ratio',
      {
        status: 'ok',
        current,
        previous,
        currentValue: 88,
        previousValue: 100,
        delta: -12,
        ratio: -0.12,
      },
      'hours',
      '↓ 12% vs previous period',
      '↓ 12% vs. período anterior',
    ],
    [
      'no change with a ratio',
      {
        status: 'ok',
        current,
        previous,
        currentValue: 100,
        previousValue: 100,
        delta: 0,
        ratio: 0,
      },
      'hours',
      '0% vs previous period',
      '0% vs. período anterior',
    ],
    [
      'a rise without a ratio, when the previous value is 0',
      {
        status: 'ok',
        current,
        previous,
        currentValue: 5,
        previousValue: 0,
        delta: 5,
      },
      'hours',
      '↑ 5 h vs previous period',
      '↑ 5 h vs. período anterior',
    ],
    [
      'no change without a ratio, when both values are 0',
      {
        status: 'ok',
        current,
        previous,
        currentValue: 0,
        previousValue: 0,
        delta: 0,
      },
      'hours',
      '0 h vs previous period',
      '0 h vs. período anterior',
    ],
  ])(
    'words %s',
    (_label, comparison, unit, englishChange, portugueseChange) => {
      expect(describeIn('en', comparison, unit).change).toBe(englishChange);
      expect(describeIn('pt', comparison, unit).change).toBe(portugueseChange);
    },
  );

  it.each<Language>(['en', 'pt'])(
    'gives the windows of an ok comparison in %s',
    language => {
      const comparison: Comparison = {
        status: 'ok',
        current,
        previous,
        currentValue: 137,
        previousValue: 100,
        delta: 37,
        ratio: 0.37,
      };
      expect(describeIn(language, comparison, 'hours').details).toEqual([
        windowsLine[language],
      ]);
    },
  );

  it.each<[ComparisonGap, string, string]>([
    [
      'current-incomplete',
      'Some days of this period were not collected.',
      'Alguns dias deste período não foram coletados.',
    ],
    [
      'previous-incomplete',
      'The previous period was not fully collected.',
      'O período anterior não foi coletado por inteiro.',
    ],
    [
      'no-value',
      'One of the periods has no value.',
      'Um dos períodos não tem valor.',
    ],
  ])(
    'an unavailable comparison (%s) reads No comparison with its windows and reason',
    (reason, englishReason, portugueseReason) => {
      const comparison: Comparison = {
        status: 'unavailable',
        reason,
        current,
        previous,
      };
      expect(describeIn('en', comparison, 'hours')).toEqual({
        change: 'No comparison',
        details: [windowsLine.en, englishReason],
      });
      expect(describeIn('pt', comparison, 'hours')).toEqual({
        change: 'Sem comparação',
        details: [windowsLine.pt, portugueseReason],
      });
    },
  );
});
