import { mockServices } from '@backstage/backend-test-utils';
import { JsonObject } from '@backstage/types';
import { BUILTIN_MEASURE_IDS } from '@veecode-platform/backstage-plugin-platform-value-common';
import { BUILTIN_MEASURES, readPlatformValueConfig } from './config';

function read(platformValue?: JsonObject) {
  return readPlatformValueConfig(
    mockServices.rootConfig({
      data: platformValue ? { platformValue } : {},
    }),
  );
}

function measure(id: string, overrides: JsonObject = {}): JsonObject {
  return {
    id,
    title: id,
    category: 'adoption',
    unit: 'count',
    source: 'loki',
    query: '{}',
    ...overrides,
  };
}

const HOUR = 60 * 60 * 1000;

describe('readPlatformValueConfig', () => {
  it('applies the defaults when nothing is configured', () => {
    const config = read();

    expect(config).toMatchObject({
      timeZone: 'UTC',
      lookbackDays: 7,
      backfillDays: 90,
      excludedUsers: [],
      excludedGroups: [],
      sources: {},
      measures: [],
    });
    expect(config.pillars).toEqual({
      'time-saved': {
        headline: 'time-saved',
        supporting: ['runs-without-estimate'],
      },
      'queue-avoided': {
        headline: 'template-runs',
        supporting: ['run-duration', 'template-users'],
      },
      'loss-avoided': { supporting: [] },
      adoption: { supporting: [] },
    });
  });

  it('collects every hour by default, with a 30 minute timeout and a 1 minute first delay', () => {
    expect(read().schedule).toEqual({
      frequency: { hours: 1 },
      timeout: { minutes: 30 },
      initialDelay: { minutes: 1 },
    });
  });

  it.each([
    ['default schedule', undefined, 2 * HOUR],
    [
      '15 minute frequency',
      { schedule: { frequency: { minutes: 15 }, timeout: { minutes: 5 } } },
      30 * 60 * 1000,
    ],
    [
      'cron',
      {
        schedule: { frequency: { cron: '0 3 * * *' }, timeout: { minutes: 5 } },
      },
      36 * HOUR,
    ],
  ])('marks a source stale after %s', (_label, platformValue, staleAfterMs) => {
    expect(read(platformValue).staleAfterMs).toBe(staleAfterMs);
  });

  it('exposes the built-in definitions in BUILTIN_MEASURE_IDS order, without titles', () => {
    expect(BUILTIN_MEASURES.map(builtin => builtin.id)).toEqual(
      BUILTIN_MEASURE_IDS,
    );
    for (const builtin of BUILTIN_MEASURES) {
      expect(builtin).toMatchObject({
        origin: 'builtin',
        source: 'scaffolder',
      });
      expect(builtin).not.toHaveProperty('title');
    }
  });

  it.each([
    [
      'time zone that is not an IANA zone',
      { timeZone: 'Mars/Olympus' },
      /platformValue\.timeZone must be an IANA time zone.*Mars\/Olympus/,
    ],
    ['lookbackDays of 0', { lookbackDays: 0 }, /platformValue\.lookbackDays/],
    [
      'backfillDays of 1.5',
      { backfillDays: 1.5 },
      /platformValue\.backfillDays/,
    ],
    [
      'excluded group that is not a group ref',
      { timeSaved: { excludedGroups: ['component:x'] } },
      /platformValue\.timeSaved\.excludedGroups must name group entities, got 'component:x'/,
    ],
    [
      'excluded user that is not a user ref',
      { timeSaved: { excludedUsers: ['group:default/platform-team'] } },
      /platformValue\.timeSaved\.excludedUsers must name user entities, got 'group:default\/platform-team'/,
    ],
    [
      'excluded ref that does not parse',
      { timeSaved: { excludedUsers: ['user:'] } },
      /platformValue\.timeSaved\.excludedUsers must hold entity refs, got 'user:'/,
    ],
    [
      'source base URL that is not absolute',
      { sources: { loki: { baseUrl: 'logs.internal' } } },
      /platformValue\.sources\.loki\.baseUrl must be an absolute URL/,
    ],
    [
      'source base URL with a user and a password but no scheme',
      { sources: { loki: { baseUrl: 'reader_1:s3cret@logs.example.com' } } },
      /^platformValue\.sources\.loki\.baseUrl must be an absolute URL, such as https:\/\/loki\.example\.com$/,
    ],
  ])(
    'rejects an invalid %s, naming the key',
    (_label, platformValue, message) => {
      expect(() => read(platformValue)).toThrow(message);
    },
  );

  it('reads the schedule from config when it is present', () => {
    const config = read({
      schedule: { frequency: { minutes: 15 }, timeout: { minutes: 5 } },
    });

    expect(config.schedule).toMatchObject({
      frequency: { minutes: 15 },
      timeout: { minutes: 5 },
    });
  });

  it('normalises the excluded users and groups to full entity refs, in lower case', () => {
    const config = read({
      timeSaved: {
        excludedUsers: ['user:default/Platform-Admin', 'alice'],
        excludedGroups: ['group:default/Platform-Team', 'platform-team'],
      },
    });

    expect(config.excludedUsers).toEqual([
      'user:default/platform-admin',
      'user:default/alice',
    ]);
    expect(config.excludedGroups).toEqual([
      'group:default/platform-team',
      'group:default/platform-team',
    ]);
  });

  it('strips trailing slashes from source base URLs and keeps the headers', () => {
    const config = read({
      sources: {
        prometheus: {
          baseUrl: 'https://metrics.example.test/api/v1///',
          headers: { 'X-Scope-OrgID': 'platform' },
        },
      },
    });

    expect(config.sources.prometheus).toEqual({
      baseUrl: 'https://metrics.example.test/api/v1',
      headers: { 'X-Scope-OrgID': 'platform' },
    });
    expect(config.sources.loki).toBeUndefined();
  });

  it('reads configured measures as measured, with the sum as the default aggregation', () => {
    const config = read({
      sources: { prometheus: { baseUrl: 'https://metrics.example.test' } },
      measures: [
        {
          id: 'ingress-requests',
          title: 'Requests served',
          category: 'queue-avoided',
          unit: 'count',
          source: 'prometheus',
          query: 'sum(increase(http_requests_total[1d]))',
        },
      ],
    });

    expect(config.measures).toEqual([
      {
        origin: 'configured',
        id: 'ingress-requests',
        title: 'Requests served',
        description: undefined,
        category: 'queue-avoided',
        kind: 'measured',
        unit: 'count',
        source: 'prometheus',
        aggregation: 'sum',
        query: 'sum(increase(http_requests_total[1d]))',
      },
    ]);
  });

  it.each([
    [
      'a built-in id',
      measure('time-saved', { category: 'time-saved', unit: 'hours' }),
      /platformValue\.measures\[0\]\.id 'time-saved' is the id of a built-in measure/,
    ],
    [
      'an unknown category',
      measure('x', { category: 'money' }),
      /platformValue\.measures\[0\]\.category must be one of/,
    ],
    [
      'an unknown unit',
      measure('x', { unit: 'bananas' }),
      /platformValue\.measures\[0\]\.unit must be one of/,
    ],
    [
      'an unknown source',
      measure('x', { source: 'elastic' }),
      /platformValue\.measures\[0\]\.source must be one of prometheus, loki/,
    ],
  ])(
    'rejects a measure with %s, naming the key',
    (_label, definition, message) => {
      expect(() => read({ measures: [definition] })).toThrow(message);
    },
  );

  it.each([
    ['a currency code', { unit: 'currency', currency: 'EUR' }, 'EUR'],
    [
      'a currency code in lower case',
      { unit: 'currency', currency: 'brl' },
      'BRL',
    ],
  ])(
    'reads a measure in the currency unit with %s',
    (_label, overrides, currency) => {
      const config = read({ measures: [measure('cost', overrides)] });

      expect(config.measures[0].unit).toEqual({ currency });
    },
  );

  it('keeps usd as a unit of its own, whatever currency is written next to it', () => {
    const config = read({
      measures: [
        measure('cost', { unit: 'usd' }),
        measure('other-cost', { unit: 'usd', currency: 'EUR' }),
      ],
    });

    expect(config.measures.map(({ unit }) => unit)).toEqual(['usd', 'usd']);
  });

  it.each([
    ['no currency', { unit: 'currency' }, 'got none'],
    [
      'a currency that is not a code',
      { unit: 'currency', currency: 'euro' },
      "got 'euro'",
    ],
  ])(
    'rejects a measure in the currency unit with %s, naming the key',
    (_label, overrides, got) => {
      expect(() => read({ measures: [measure('cost', overrides)] })).toThrow(
        `platformValue.measures[0].currency must be a three-letter ISO 4217 code such as 'EUR' when the unit is currency, ${got}`,
      );
    },
  );

  it('accepts a measure that writes $excludedOwners as a quoted value when someone is excluded', () => {
    const query = 'count(a{owner!~"$excludedOwners"})';
    const config = read({
      timeSaved: { excludedGroups: ['platform-team'] },
      measures: [measure('business-people', { query })],
    });

    expect(config.measures[0].query).toBe(query);
  });

  it('rejects $excludedOwners outside a whole quoted value', () => {
    expect(() =>
      read({
        timeSaved: { excludedGroups: ['platform-team'] },
        measures: [
          measure('business-people', {
            query: 'count(a{owner!~"$excludedOwners|ana"})',
          }),
        ],
      }),
    ).toThrow(
      'platformValue.measures[0].query must write $excludedOwners as a whole quoted value',
    );
  });

  it('rejects $excludedOwners when no user or group is excluded', () => {
    expect(() =>
      read({
        measures: [
          measure('business-people', {
            query: 'count(a{owner!~"$excludedOwners"})',
          }),
        ],
      }),
    ).toThrow(
      "platformValue.measures 'business-people' uses $excludedOwners, but platformValue.timeSaved has no excludedUsers or excludedGroups",
    );
  });

  it('rejects two measures that share an id', () => {
    const duplicate = measure('dup');
    expect(() => read({ measures: [duplicate, duplicate] })).toThrow(
      /platformValue\.measures\[1\]\.id 'dup' is used by more than one measure/,
    );
  });

  it('defaults loss-avoided and adoption to their first configured measure, with up to two supporting', () => {
    const config = read({
      measures: [
        measure('incidents', { category: 'loss-avoided' }),
        measure('logins'),
        measure('signups'),
        measure('invites'),
        measure('exports'),
      ],
    });

    expect(config.pillars['loss-avoided']).toEqual({
      headline: 'incidents',
      supporting: [],
    });
    expect(config.pillars.adoption).toEqual({
      headline: 'logins',
      supporting: ['signups', 'invites'],
    });
  });

  it('replaces a configured pillar whole and keeps the defaults of the others', () => {
    const config = read({
      measures: [
        measure('incidents', { category: 'loss-avoided' }),
        measure('logins'),
        measure('signups'),
      ],
      pillars: {
        'queue-avoided': {
          headline: 'run-duration',
          supporting: ['template-users'],
        },
        adoption: { headline: 'signups' },
      },
    });

    expect(config.pillars).toEqual({
      'time-saved': {
        headline: 'time-saved',
        supporting: ['runs-without-estimate'],
      },
      'queue-avoided': {
        headline: 'run-duration',
        supporting: ['template-users'],
      },
      'loss-avoided': { headline: 'incidents', supporting: [] },
      adoption: { headline: 'signups', supporting: [] },
    });
  });

  it.each([
    [
      'names no known measure',
      { pillars: { adoption: { headline: 'missing-measure' } } },
      /platformValue\.pillars\.adoption\.headline names 'missing-measure', which is not a built-in or configured measure/,
    ],
    [
      'lists a supporting measure of another pillar',
      { pillars: { 'time-saved': { supporting: ['template-runs'] } } },
      /platformValue\.pillars\.time-saved\.supporting\[0\] names 'template-runs', a measure of 'queue-avoided', not of 'time-saved'/,
    ],
    [
      'names a headline measure of another pillar',
      { pillars: { adoption: { headline: 'template-runs' } } },
      /platformValue\.pillars\.adoption\.headline names 'template-runs', a measure of 'queue-avoided', not of 'adoption'/,
    ],
    [
      'lists more than two supporting measures',
      {
        measures: ['a', 'b', 'c'].map(id =>
          measure(id, { category: 'loss-avoided', unit: 'usd' }),
        ),
        pillars: { 'loss-avoided': { supporting: ['a', 'b', 'c'] } },
      },
      /platformValue\.pillars\.loss-avoided\.supporting takes at most 2 measures, got 3/,
    ],
    [
      'binds the same measure twice',
      {
        pillars: {
          'queue-avoided': {
            headline: 'template-runs',
            supporting: ['template-runs'],
          },
        },
      },
      /platformValue\.pillars\.queue-avoided names 'template-runs' more than once/,
    ],
    [
      'has a key that is not a category',
      { pillars: { savings: { headline: 'time-saved' } } },
      /platformValue\.pillars\.savings must be one of time-saved, queue-avoided, loss-avoided, adoption/,
    ],
  ])(
    'rejects a pillar that %s, naming the key',
    (_label, platformValue, message) => {
      expect(() => read(platformValue)).toThrow(message);
    },
  );
});
