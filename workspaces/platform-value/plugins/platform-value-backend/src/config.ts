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
  EXCLUDED_OWNERS,
  quotesExcludedOwners,
  usesExcludedOwners,
} from './domain/ownerFilter';
import {
  BUILTIN_MEASURE_IDS,
  BuiltinMeasureDefinition,
  ConfiguredMeasureDefinition,
  MEASURE_CATEGORIES,
  MeasureCategory,
  MeasureUnit,
  PeriodAggregation,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { BUILTINS } from './domain/builtins';
import { staleAfterMs } from './domain/sourceState';

type ConfigReader = NonNullable<
  ReturnType<RootConfigService['getOptionalConfig']>
>;

export interface SourceConfig {
  baseUrl: string;
  headers?: Record<string, string>;
}

export type ConfiguredMeasure = ConfiguredMeasureDefinition & {
  query: string;
};

export interface PillarBinding {
  headline?: string;
  supporting: string[];
}

export interface PlatformValueConfig {
  timeZone: string;
  lookbackDays: number;
  backfillDays: number;
  schedule: SchedulerServiceTaskScheduleDefinition;
  excludedUsers: string[];
  excludedGroups: string[];
  sources: { prometheus?: SourceConfig; loki?: SourceConfig };
  measures: ConfiguredMeasure[];
  pillars: Record<MeasureCategory, PillarBinding>;
  staleAfterMs: number;
}

export const BUILTIN_MEASURES: BuiltinMeasureDefinition[] =
  BUILTIN_MEASURE_IDS.map(id => BUILTINS[id].definition);

const CONFIGURABLE_UNITS = [
  'hours',
  'minutes',
  'count',
  'people',
  'percent',
  'usd',
  'currency',
] as const;

const CONFIGURABLE_AGGREGATIONS: readonly PeriodAggregation[] = [
  'sum',
  'avg',
  'max',
  'last',
];

const SUPPORTING_LIMIT = 2;

const DEFAULT_SCHEDULE = (): SchedulerServiceTaskScheduleDefinition => ({
  frequency: { hours: 1 },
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
  const schedule = readSchedule(root);
  const excludedUsers = readEntityRefs(
    root,
    'platformValue.timeSaved.excludedUsers',
    'user',
  );
  const excludedGroups = readEntityRefs(
    root,
    'platformValue.timeSaved.excludedGroups',
    'group',
  );
  const asking = measures.find(measure => usesExcludedOwners(measure.query));
  if (
    asking !== undefined &&
    excludedUsers.length === 0 &&
    excludedGroups.length === 0
  ) {
    throw new InputError(
      `platformValue.measures '${asking.id}' uses ${EXCLUDED_OWNERS}, but platformValue.timeSaved has no excludedUsers or excludedGroups`,
    );
  }

  return {
    timeZone,
    lookbackDays: readPositiveInteger(root, 'platformValue.lookbackDays', 7),
    backfillDays: readPositiveInteger(root, 'platformValue.backfillDays', 90),
    schedule,
    excludedUsers,
    excludedGroups,
    sources,
    measures,
    pillars: readPillars(root, measures),
    staleAfterMs: staleAfterMs(schedule.frequency),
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
      `${base}.baseUrl must be an absolute URL, such as https://${source}.example.com`,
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
    const query = entry.getString('query');
    if (!quotesExcludedOwners(query)) {
      throw new InputError(
        `${at}.query must write ${EXCLUDED_OWNERS} as a whole quoted value, such as owner!~"${EXCLUDED_OWNERS}"`,
      );
    }

    return {
      origin: 'configured',
      id,
      title: entry.getString('title'),
      description: entry.getOptionalString('description'),
      category: oneOf(
        entry.getString('category'),
        MEASURE_CATEGORIES,
        `${at}.category`,
      ),
      kind: 'measured',
      unit: readUnit(entry, at),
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
      query,
    };
  });
}

function readUnit(entry: ConfigReader, at: string): MeasureUnit {
  const unit = oneOf(entry.getString('unit'), CONFIGURABLE_UNITS, `${at}.unit`);
  if (unit !== 'currency') {
    return unit;
  }
  const currency = entry.getOptionalString('currency');
  if (currency === undefined || !/^[A-Z]{3}$/i.test(currency)) {
    throw new InputError(
      `${at}.currency must be a three-letter ISO 4217 code such as 'EUR' when the unit is currency, got ${
        currency === undefined ? 'none' : `'${currency}'`
      }`,
    );
  }
  return { currency: currency.toUpperCase() };
}

function defaultPillars(
  measures: ConfiguredMeasure[],
): Record<MeasureCategory, PillarBinding> {
  return {
    'time-saved': {
      headline: 'time-saved',
      supporting: ['runs-without-estimate'],
    },
    'queue-avoided': {
      headline: 'template-runs',
      supporting: ['run-duration', 'template-users'],
    },
    'loss-avoided': configuredDefault('loss-avoided', measures),
    adoption: configuredDefault('adoption', measures),
  };
}

function configuredDefault(
  category: MeasureCategory,
  measures: ConfiguredMeasure[],
): PillarBinding {
  const ids = measures
    .filter(measure => measure.category === category)
    .map(measure => measure.id);
  return {
    headline: ids[0],
    supporting: ids.slice(1, 1 + SUPPORTING_LIMIT),
  };
}

function readPillars(
  root: RootConfigService,
  measures: ConfiguredMeasure[],
): Record<MeasureCategory, PillarBinding> {
  const pillars = defaultPillars(measures);
  const overrides = root.getOptionalConfig('platformValue.pillars');
  if (!overrides) {
    return pillars;
  }

  const categoryOf = new Map<string, MeasureCategory>();
  for (const measure of [...BUILTIN_MEASURES, ...measures]) {
    categoryOf.set(measure.id, measure.category);
  }

  for (const key of overrides.keys()) {
    const category = oneOf(
      key,
      MEASURE_CATEGORIES,
      `platformValue.pillars.${key}`,
    );
    pillars[category] = readPillar(
      overrides.getConfig(key),
      category,
      categoryOf,
    );
  }
  return pillars;
}

function readPillar(
  pillar: ConfigReader,
  category: MeasureCategory,
  categoryOf: ReadonlyMap<string, MeasureCategory>,
): PillarBinding {
  const at = `platformValue.pillars.${category}`;
  const headline = pillar.getOptionalString('headline');
  const supporting = pillar.getOptionalStringArray('supporting') ?? [];

  if (supporting.length > SUPPORTING_LIMIT) {
    throw new InputError(
      `${at}.supporting takes at most ${SUPPORTING_LIMIT} measures, got ${supporting.length}`,
    );
  }
  if (headline !== undefined) {
    checkBinding(`${at}.headline`, headline, category, categoryOf);
  }
  supporting.forEach((id, index) =>
    checkBinding(`${at}.supporting[${index}]`, id, category, categoryOf),
  );

  const seen = new Set<string>();
  for (const id of headline === undefined
    ? supporting
    : [headline, ...supporting]) {
    if (seen.has(id)) {
      throw new InputError(`${at} names '${id}' more than once`);
    }
    seen.add(id);
  }

  return { headline, supporting };
}

function checkBinding(
  key: string,
  id: string,
  category: MeasureCategory,
  categoryOf: ReadonlyMap<string, MeasureCategory>,
): void {
  const owner = categoryOf.get(id);
  if (owner === undefined) {
    throw new InputError(
      `${key} names '${id}', which is not a built-in or configured measure`,
    );
  }
  if (owner !== category) {
    throw new InputError(
      `${key} names '${id}', a measure of '${owner}', not of '${category}'`,
    );
  }
}
