import { mockApis } from '@backstage/test-utils';
import type {
  MeasureCategory,
  MeasureDefinition,
  MeasureResult,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import {
  platformValueTranslationRef,
  type ValueTranslate,
} from '../../translations';
import { ptMessages } from '../../translations/pt';
import {
  estimateSourceText,
  notConnectedText,
  type NotConnectedPillar,
} from './messageKeys';

const snapshot = mockApis
  .translation()
  .getTranslation(platformValueTranslationRef);
if (!snapshot.ready) throw new Error('translation not ready');
const { t } = snapshot;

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
  it.each<[string, NotConnectedPillar, string]>([
    [
      'names only the source of the measure that reads an unconfigured source',
      notConnected('loss-avoided', 'source-not-configured', [
        readingResult(prometheusLoss, { status: 'ok', value: 42 }),
        readingResult(lokiLoss, unconfigured),
      ]),
      'The measures of this pillar read Loki, which is not configured.',
    ],
    [
      'names each unconfigured source once, in measure order',
      notConnected('loss-avoided', 'source-not-configured', [
        readingResult(lokiLoss, unconfigured),
        readingResult(prometheusLoss, unconfigured),
        readingResult({ ...lokiLoss, id: 'loki-other' }, unconfigured),
      ]),
      'The measures of this pillar read Loki / Prometheus, which is not configured.',
    ],
    [
      'falls back to the loss-avoided text when no measure reads an unconfigured source',
      notConnected('loss-avoided', 'source-not-configured', [
        readingResult(prometheusLoss, { status: 'ok', value: 42 }),
      ]),
      'No source measures this pillar yet. An administrator connects one by adding a Prometheus or Loki measure with category loss-avoided to platformValue.measures.',
    ],
    [
      'gives the no-measure text for loss-avoided',
      notConnected('loss-avoided', 'no-measure'),
      'No source measures this pillar yet. An administrator connects one by adding a Prometheus or Loki measure with category loss-avoided to platformValue.measures.',
    ],
    [
      'gives the no-measure text for adoption',
      notConnected('adoption', 'no-measure'),
      'No source measures this pillar yet. An administrator connects one by adding a Prometheus or Loki measure with category adoption to platformValue.measures.',
    ],
    [
      'gives the no-measure text for time-saved',
      notConnected('time-saved', 'no-measure'),
      'No measure is configured for this pillar.',
    ],
    [
      'gives the no-measure text for queue-avoided',
      notConnected('queue-avoided', 'no-measure'),
      'No measure is configured for this pillar.',
    ],
  ])('%s', (_title, pillar, expected) => {
    expect(notConnectedText(pillar, t)).toBe(expected);
  });
});

describe('estimateSourceText', () => {
  // The app's translation API is not exported to plugins, so the Portuguese
  // messages are read directly.
  const messages: Record<string, string> = ptMessages;
  const inPortuguese = ((key: string) =>
    messages[key]) as unknown as ValueTranslate;

  const ENGLISH = "(filled in later, from the template's current estimate)";
  const PORTUGUESE = '(preenchida depois, pela estimativa atual do template)';

  it.each<[string, string | undefined, string, string]>([
    [
      'the marker after the source of the template',
      `Platform team ${ENGLISH}`,
      `Platform team ${ENGLISH}`,
      `Platform team ${PORTUGUESE}`,
    ],
    ['the marker alone', ENGLISH, ENGLISH, PORTUGUESE],
    [
      'the marker of a run stored in Portuguese',
      `Platform team ${PORTUGUESE}`,
      `Platform team ${ENGLISH}`,
      `Platform team ${PORTUGUESE}`,
    ],
    [
      'a source without a marker as written',
      'Platform team',
      'Platform team',
      'Platform team',
    ],
    [
      'a run without a source as not recorded',
      undefined,
      'Not recorded',
      'Não registrado',
    ],
  ])('shows %s', (_label, source, english, portuguese) => {
    expect(estimateSourceText(source, t)).toBe(english);
    expect(estimateSourceText(source, inPortuguese)).toBe(portuguese);
  });
});
