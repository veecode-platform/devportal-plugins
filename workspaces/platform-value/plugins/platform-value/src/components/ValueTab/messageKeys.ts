import {
  FILLED_LATER_MARKER,
  type BuiltinMeasureId,
  type MeasureCategory,
  type MeasureDefinition,
  type PillarView,
  type SourceId,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import type { ValueTranslate } from '../../translations';

export const PILLAR_KEYS = {
  'time-saved': {
    title: 'pillars.timeSaved.title',
    definition: 'pillars.timeSaved.definition',
  },
  'queue-avoided': {
    title: 'pillars.queueAvoided.title',
    definition: 'pillars.queueAvoided.definition',
  },
  'loss-avoided': {
    title: 'pillars.lossAvoided.title',
    definition: 'pillars.lossAvoided.definition',
  },
  adoption: {
    title: 'pillars.adoption.title',
    definition: 'pillars.adoption.definition',
  },
} as const satisfies Record<
  MeasureCategory,
  { title: string; definition: string }
>;

export const BUILTIN_MEASURE_KEYS = {
  'time-saved': {
    label: 'measures.timeSaved.label',
    title: 'measures.timeSaved.title',
    description: 'measures.timeSaved.description',
  },
  'template-runs': {
    label: 'measures.templateRuns.label',
    title: 'measures.templateRuns.title',
    description: 'measures.templateRuns.description',
  },
  'run-duration': {
    label: 'measures.runDuration.label',
    title: 'measures.runDuration.title',
    description: 'measures.runDuration.description',
  },
  'runs-without-estimate': {
    label: 'measures.runsWithoutEstimate.label',
    title: 'measures.runsWithoutEstimate.title',
    description: 'measures.runsWithoutEstimate.description',
  },
  'template-users': {
    label: 'measures.templateUsers.label',
    title: 'measures.templateUsers.title',
    description: 'measures.templateUsers.description',
  },
} as const satisfies Record<
  BuiltinMeasureId,
  { label: string; title: string; description: string }
>;

export const SOURCE_NAME_KEYS = {
  scaffolder: 'sourceNames.scaffolder',
  prometheus: 'sourceNames.prometheus',
  loki: 'sourceNames.loki',
} as const satisfies Record<SourceId, string>;

export function measureLabel(
  measure: MeasureDefinition,
  t: ValueTranslate,
): string {
  return measure.origin === 'builtin'
    ? t(BUILTIN_MEASURE_KEYS[measure.id].label)
    : measure.title;
}

export function measureTitle(
  measure: MeasureDefinition,
  t: ValueTranslate,
): string {
  return measure.origin === 'builtin'
    ? t(BUILTIN_MEASURE_KEYS[measure.id].title)
    : measure.title;
}

export function measureDescription(
  measure: MeasureDefinition,
  t: ValueTranslate,
): string | undefined {
  if (measure.origin === 'builtin') {
    return t(BUILTIN_MEASURE_KEYS[measure.id].description);
  }
  return measure.description;
}

/** The measure that the fixed text of a pillar defines. The other two texts fit any measure. */
const DEFINED_MEASURE: Partial<Record<MeasureCategory, BuiltinMeasureId>> = {
  'time-saved': 'time-saved',
  'queue-avoided': 'template-runs',
};

/**
 * The definition a pillar card shows. When the text of the pillar defines one
 * measure and the headline is another, the headline's own description takes its
 * place, when it has one.
 */
export function pillarDefinition(
  pillar: PillarView,
  t: ValueTranslate,
): string | undefined {
  const defined = DEFINED_MEASURE[pillar.pillar];
  if (
    defined !== undefined &&
    pillar.state === 'connected' &&
    pillar.headline.measure.id !== defined
  ) {
    return measureDescription(pillar.headline.measure, t);
  }
  return t(PILLAR_KEYS[pillar.pillar].definition);
}

/** The markers a stored source can end with. Older rows have the Portuguese one. */
const FILLED_LATER_MARKERS = [
  FILLED_LATER_MARKER,
  '(preenchida depois, pela estimativa atual do template)',
];

export function estimateSourceText(
  source: string | undefined,
  t: ValueTranslate,
): string {
  if (source === undefined) {
    return t('detail.estimateNotRecorded');
  }
  const marker = FILLED_LATER_MARKERS.find(text => source.endsWith(text));
  return marker === undefined
    ? source
    : source.slice(0, -marker.length) + t('detail.estimateFilledLater');
}

export type NotConnectedPillar = Extract<
  PillarView,
  { state: 'not-connected' }
>;

export function notConnectedText(
  pillar: NotConnectedPillar,
  t: ValueTranslate,
): string {
  const unconfigured = pillar.measures.filter(
    ({ period }) =>
      period.reading.status === 'no-data' &&
      period.reading.reason === 'source-not-configured',
  );
  const sources = [
    ...new Set(
      unconfigured.map(({ measure }) => t(SOURCE_NAME_KEYS[measure.source])),
    ),
  ];
  if (sources.length > 0) {
    return t('notConnected.sourceNotConfigured', {
      sources: sources.join(' / '),
    });
  }
  switch (pillar.pillar) {
    case 'loss-avoided':
      return t('notConnected.noMeasureLossAvoided');
    case 'adoption':
      return t('notConnected.noMeasureAdoption');
    default:
      return t('notConnected.noMeasureOther');
  }
}
