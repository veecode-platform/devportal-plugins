import { mockApis } from '@backstage/test-utils';
import type {
  MeasureCategory,
  MeasureDefinition,
  MeasureResult,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { platformValueTranslationRef } from '../../translations';
import { notConnectedText, type NotConnectedPillar } from './messageKeys';

const t = mockApis.translation().getTranslation(platformValueTranslationRef).t;

const prometheusLoss: MeasureDefinition = {
  origin: 'configured',
  id: 'incident-loss',
  title: 'Incident loss',
  source: 'prometheus',
  category: 'loss-avoided',
  kind: 'measured',
  unit: 'usd',
  aggregation: 'sum',
};

const lokiLoss: MeasureDefinition = {
  ...prometheusLoss,
  id: 'loki-loss',
  title: 'Loki loss',
  source: 'loki',
};

function readingResult(
  measure: MeasureDefinition,
  reading: MeasureResult['period']['reading'],
): MeasureResult {
  return { measure, period: { reading, collectedDays: 0, days: 28 } };
}

const unconfigured = {
  status: 'no-data',
  reason: 'source-not-configured',
} as const;

function notConnected(
  pillar: MeasureCategory,
  reason: NotConnectedPillar['reason'],
  measures: MeasureResult[] = [],
): NotConnectedPillar {
  return { pillar, state: 'not-connected', reason, measures };
}

describe('notConnectedText', () => {
  it('names only the source of the measure that reads an unconfigured source', () => {
    const pillar = notConnected('loss-avoided', 'source-not-configured', [
      readingResult(prometheusLoss, { status: 'ok', value: 42 }),
      readingResult(lokiLoss, unconfigured),
    ]);

    expect(notConnectedText(pillar, t)).toBe(
      'The measures of this pillar read Loki, which is not configured.',
    );
  });

  it('names each unconfigured source once, in measure order', () => {
    const pillar = notConnected('loss-avoided', 'source-not-configured', [
      readingResult(lokiLoss, unconfigured),
      readingResult(prometheusLoss, unconfigured),
      readingResult({ ...lokiLoss, id: 'loki-other' }, unconfigured),
    ]);

    expect(notConnectedText(pillar, t)).toBe(
      'The measures of this pillar read Loki / Prometheus, which is not configured.',
    );
  });

  it('falls back to the loss-avoided text when no measure reads an unconfigured source', () => {
    const pillar = notConnected('loss-avoided', 'source-not-configured', [
      readingResult(prometheusLoss, { status: 'ok', value: 42 }),
    ]);

    expect(notConnectedText(pillar, t)).toBe(
      'No source measures this pillar yet. An administrator connects one by adding a Prometheus or Loki measure with category loss-avoided to platformValue.measures.',
    );
  });

  it.each<[MeasureCategory, string]>([
    [
      'loss-avoided',
      'No source measures this pillar yet. An administrator connects one by adding a Prometheus or Loki measure with category loss-avoided to platformValue.measures.',
    ],
    [
      'adoption',
      'No source measures this pillar yet. An administrator connects one by adding a Prometheus or Loki measure with category adoption to platformValue.measures.',
    ],
    ['time-saved', 'No measure is configured for this pillar.'],
    ['queue-avoided', 'No measure is configured for this pillar.'],
  ])('gives the no-measure text for %s', (pillar, expected) => {
    expect(notConnectedText(notConnected(pillar, 'no-measure'), t)).toBe(
      expected,
    );
  });
});
