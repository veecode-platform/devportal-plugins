import {
  readSchedulerServiceTaskScheduleDefinitionFromConfig,
  RootConfigService,
  SchedulerServiceTaskScheduleDefinition,
} from '@backstage/backend-plugin-api';
import {
  CompoundEntityRef,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { InputError } from '@backstage/errors';
import {
  MEASURE_CATEGORIES,
  MeasureCategory,
  MeasureDefinition,
  MeasureUnit,
  PeriodAggregation,
} from '@veecode-platform/backstage-plugin-platform-value-common';

export interface SourceConfig {
  baseUrl: string;
  headers?: Record<string, string>;
}

export type ConfiguredMeasure = MeasureDefinition & {
  source: 'prometheus' | 'loki';
  query: string;
};

export interface PlatformValueConfig {
  timeZone: string;
  lookbackDays: number;
  backfillDays: number;
  schedule: SchedulerServiceTaskScheduleDefinition;
  excludedUsers: string[];
  excludedGroups: string[];
  sources: { prometheus?: SourceConfig; loki?: SourceConfig };
  measures: ConfiguredMeasure[];
  headlines: Partial<Record<MeasureCategory, string>>;
}

export const BUILTIN_MEASURES: MeasureDefinition[] = [
  {
    id: 'time-saved',
    title: 'Time saved by templates',
    description:
      'Completed template runs by people outside the excluded groups, times the estimate on each template.',
    category: 'time-saved',
    kind: 'estimated',
    unit: 'hours',
    source: 'scaffolder',
    aggregation: 'sum',
  },
  {
    id: 'template-runs',
    title: 'Environments created without a request',
    description:
      'Completed template runs by people outside the excluded groups.',
    category: 'queue-avoided',
    kind: 'measured',
    unit: 'count',
    source: 'scaffolder',
    aggregation: 'sum',
  },
  {
    id: 'run-duration',
    title: 'Median time to create',
    description: 'Median minutes from starting a template to its completion.',
    category: 'queue-avoided',
    kind: 'measured',
    unit: 'minutes',
    source: 'scaffolder',
    aggregation: 'median',
  },
];

const MEASURE_UNITS: readonly MeasureUnit[] = [
  'hours',
  'minutes',
  'count',
  'people',
  'percent',
  'usd',
];

const CONFIGURABLE_AGGREGATIONS: readonly PeriodAggregation[] = [
  'sum',
  'avg',
  'max',
  'last',
];

const DEFAULT_SCHEDULE = (): SchedulerServiceTaskScheduleDefinition => ({
  frequency: { hours: 24 },
  timeout: { minutes: 30 },
  initialDelay: { minutes: 1 },
});

export function readPlatformValueConfig(
  root: RootConfigService,
): PlatformValueConfig {
  const timeZone = root.getOptionalString('platformValue.timeZone') ?? 'UTC';
  if (!isIanaTimeZone(timeZone)) {
    throw new InputError(
      `platformValue.timeZone must be an IANA time zone such as 'UTC' or 'America/Sao_Paulo', got '${timeZone}'`,
    );
  }

  const sources = {
    prometheus: readSource(root, 'prometheus'),
    loki: readSource(root, 'loki'),
  };
  const measures = readMeasures(root);

  return {
    timeZone,
    lookbackDays: readPositiveInteger(root, 'platformValue.lookbackDays', 7),
    backfillDays: readPositiveInteger(root, 'platformValue.backfillDays', 90),
    schedule: readSchedule(root),
    excludedUsers: readEntityRefs(
      root,
      'platformValue.timeSaved.excludedUsers',
      'user',
    ),
    excludedGroups: readEntityRefs(
      root,
      'platformValue.timeSaved.excludedGroups',
      'group',
    ),
    sources,
    measures,
    headlines: readHeadlines(root, measures),
  };
}

function isIanaTimeZone(timeZone: string): boolean {
  try {
    Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

function isAbsoluteUrl(value: string): boolean {
  try {
    return Boolean(new URL(value));
  } catch {
    return false;
  }
}

function oneOf<T extends string>(
  value: string,
  allowed: readonly T[],
  key: string,
): T {
  const match = allowed.find(candidate => candidate === value);
  if (match === undefined) {
    throw new InputError(
      `${key} must be one of ${allowed.join(', ')}, got '${value}'`,
    );
  }
  return match;
}

function readPositiveInteger(
  root: RootConfigService,
  key: string,
  fallback: number,
): number {
  const value = root.getOptionalNumber(key) ?? fallback;
  if (!Number.isInteger(value) || value < 1) {
    throw new InputError(`${key} must be a whole number of days, got ${value}`);
  }
  return value;
}

function readSchedule(
  root: RootConfigService,
): SchedulerServiceTaskScheduleDefinition {
  const schedule = root.getOptionalConfig('platformValue.schedule');
  if (!schedule) {
    return DEFAULT_SCHEDULE();
  }
  try {
    return readSchedulerServiceTaskScheduleDefinitionFromConfig(schedule);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new InputError(`platformValue.schedule is invalid: ${message}`);
  }
}

/**
 * Full entity refs, as the catalog stores relations and the scaffolder records
 * the creator of a run. A short ref takes the kind and the namespace `default`.
 */
function readEntityRefs(
  root: RootConfigService,
  key: string,
  kind: 'user' | 'group',
): string[] {
  return (root.getOptionalStringArray(key) ?? []).map(ref => {
    let entityRef: CompoundEntityRef;
    try {
      entityRef = parseEntityRef(ref, {
        defaultKind: kind,
        defaultNamespace: 'default',
      });
    } catch (error) {
      throw new InputError(
        `${key} must hold entity refs, got '${ref}': ${errorMessage(error)}`,
      );
    }
    if (entityRef.kind !== kind) {
      throw new InputError(
        `${key} must name ${kind} entities, got '${ref}' of kind '${entityRef.kind}'`,
      );
    }
    return stringifyEntityRef(entityRef);
  });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function readSource(
  root: RootConfigService,
  source: 'prometheus' | 'loki',
): SourceConfig | undefined {
  const base = `platformValue.sources.${source}`;
  const baseUrl = root.getOptionalString(`${base}.baseUrl`);
  if (baseUrl === undefined) {
    return undefined;
  }
  if (!isAbsoluteUrl(baseUrl)) {
    throw new InputError(
      `${base}.baseUrl must be an absolute URL, got '${baseUrl}'`,
    );
  }

  const headers = root.getOptionalConfig(`${base}.headers`);
  return {
    baseUrl: baseUrl.replace(/\/+$/, ''),
    ...(headers
      ? {
          headers: Object.fromEntries(
            headers.keys().map(name => [name, headers.getString(name)]),
          ),
        }
      : {}),
  };
}

function readMeasures(root: RootConfigService): ConfiguredMeasure[] {
  const seen = new Set<string>();
  const entries = root.getOptionalConfigArray('platformValue.measures') ?? [];

  return entries.map((entry, index): ConfiguredMeasure => {
    const at = `platformValue.measures[${index}]`;
    const id = entry.getString('id');
    if (id.trim() === '') {
      throw new InputError(`${at}.id must not be empty`);
    }
    if (BUILTIN_MEASURES.some(builtin => builtin.id === id)) {
      throw new InputError(`${at}.id '${id}' is the id of a built-in measure`);
    }
    if (seen.has(id)) {
      throw new InputError(`${at}.id '${id}' is used by more than one measure`);
    }
    seen.add(id);

    return {
      id,
      title: entry.getString('title'),
      description: entry.getOptionalString('description'),
      category: oneOf(
        entry.getString('category'),
        MEASURE_CATEGORIES,
        `${at}.category`,
      ),
      kind: 'measured',
      unit: oneOf(entry.getString('unit'), MEASURE_UNITS, `${at}.unit`),
      source: oneOf(
        entry.getString('source'),
        ['prometheus', 'loki'],
        `${at}.source`,
      ),
      aggregation: oneOf(
        entry.getOptionalString('aggregation') ?? 'sum',
        CONFIGURABLE_AGGREGATIONS,
        `${at}.aggregation`,
      ),
      query: entry.getString('query'),
    };
  });
}

function readHeadlines(
  root: RootConfigService,
  measures: ConfiguredMeasure[],
): Partial<Record<MeasureCategory, string>> {
  const headlines: Partial<Record<MeasureCategory, string>> = {
    'time-saved': 'time-saved',
    'queue-avoided': 'template-runs',
  };
  for (const category of ['loss-avoided', 'adoption'] as const) {
    const first = measures.find(measure => measure.category === category);
    if (first) {
      headlines[category] = first.id;
    }
  }

  const overrides = root.getOptionalConfig('platformValue.headlines');
  if (overrides) {
    for (const key of overrides.keys()) {
      const category = oneOf(
        key,
        MEASURE_CATEGORIES,
        `platformValue.headlines.${key}`,
      );
      const measureId = overrides.getString(key);
      const known =
        BUILTIN_MEASURES.some(builtin => builtin.id === measureId) ||
        measures.some(measure => measure.id === measureId);
      if (!known) {
        throw new InputError(
          `platformValue.headlines.${key} names '${measureId}', which is not a built-in or configured measure`,
        );
      }
      headlines[category] = measureId;
    }
  }
  return headlines;
}
