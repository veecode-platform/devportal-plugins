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

  it('marks a stale source after twice the default interval', () => {
    expect(read().staleAfterMs).toBe(2 * HOUR);
  });

  it('marks a stale source after twice the configured interval', () => {
    expect(
      read({
        schedule: { frequency: { minutes: 15 }, timeout: { minutes: 5 } },
      }).staleAfterMs,
    ).toBe(30 * 60 * 1000);
  });

  it('marks a stale source after 36 hours on a cron schedule', () => {
    expect(
      read({
        schedule: { frequency: { cron: '0 3 * * *' }, timeout: { minutes: 5 } },
      }).staleAfterMs,
    ).toBe(36 * HOUR);
  });

  it('exposes the built-in definitions in BUILTIN_MEASURE_IDS order, without titles', () => {
    expect(BUILTIN_MEASURES.map(measure => measure.id)).toEqual(
      BUILTIN_MEASURE_IDS,
    );
    for (const measure of BUILTIN_MEASURES) {
      expect(measure).toMatchObject({
        origin: 'builtin',
        source: 'scaffolder',
      });
      expect(measure).not.toHaveProperty('title');
    }
  });

  it('rejects a time zone that is not an IANA zone, naming the key', () => {
    expect(() => read({ timeZone: 'Mars/Olympus' })).toThrow(
      /platformValue\.timeZone must be an IANA time zone.*Mars\/Olympus/,
    );
  });

  it('rejects a lookback that is not a positive whole number of days', () => {
    expect(() => read({ lookbackDays: 0 })).toThrow(
      /platformValue\.lookbackDays/,
    );
    expect(() => read({ backfillDays: 1.5 })).toThrow(
      /platformValue\.backfillDays/,
    );
  });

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

  it('names the key and the ref when an excluded group is not a group ref', () => {
    expect(() =>
      read({ timeSaved: { excludedGroups: ['component:x'] } }),
    ).toThrow(
      /platformValue\.timeSaved\.excludedGroups must name group entities, got 'component:x'/,
    );
  });

  it('names the key and the ref when an excluded user is not a user ref', () => {
    expect(() =>
      read({ timeSaved: { excludedUsers: ['group:default/platform-team'] } }),
    ).toThrow(
      /platformValue\.timeSaved\.excludedUsers must name user entities, got 'group:default\/platform-team'/,
    );
  });

  it('rejects an excluded ref that does not parse, naming the key', () => {
    expect(() => read({ timeSaved: { excludedUsers: ['user:'] } })).toThrow(
      /platformValue\.timeSaved\.excludedUsers must hold entity refs, got 'user:'/,
    );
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

  it('rejects a source base URL that is not absolute, naming the key', () => {
    expect(() =>
      read({ sources: { loki: { baseUrl: 'logs.internal' } } }),
    ).toThrow(/platformValue\.sources\.loki\.baseUrl must be an absolute URL/);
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
      {
        id: 'time-saved',
        title: 'x',
        category: 'time-saved',
        unit: 'hours',
        source: 'loki',
        query: '{}',
      },
      /platformValue\.measures\[0\]\.id 'time-saved' is the id of a built-in measure/,
    ],
    [
      'an unknown category',
      {
        id: 'x',
        title: 'x',
        category: 'money',
        unit: 'count',
        source: 'loki',
        query: '{}',
      },
      /platformValue\.measures\[0\]\.category must be one of/,
    ],
    [
      'an unknown unit',
      {
        id: 'x',
        title: 'x',
        category: 'adoption',
        unit: 'bananas',
        source: 'loki',
        query: '{}',
      },
      /platformValue\.measures\[0\]\.unit must be one of/,
    ],
    [
      'an unknown source',
      {
        id: 'x',
        title: 'x',
        category: 'adoption',
        unit: 'count',
        source: 'elastic',
        query: '{}',
      },
      /platformValue\.measures\[0\]\.source must be one of prometheus, loki/,
    ],
  ])(
    'rejects a measure with %s, naming the key',
    (_label, measure, message) => {
      expect(() => read({ measures: [measure] })).toThrow(message);
    },
  );

  it('rejects two measures that share an id', () => {
    const measure = {
      id: 'dup',
      title: 'x',
      category: 'adoption',
      unit: 'count',
      source: 'loki',
      query: '{}',
    };
    expect(() => read({ measures: [measure, measure] })).toThrow(
      /platformValue\.measures\[1\]\.id 'dup' is used by more than one measure/,
    );
  });

  it('defaults loss-avoided and adoption to their first configured measure, with up to two supporting', () => {
    const measure = (id: string, category: string) => ({
      id,
      title: id,
      category,
      unit: 'count',
      source: 'loki',
      query: '{}',
    });
    const config = read({
      measures: [
        measure('incidents', 'loss-avoided'),
        measure('logins', 'adoption'),
        measure('signups', 'adoption'),
        measure('invites', 'adoption'),
        measure('exports', 'adoption'),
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
    const measure = (id: string, category: string) => ({
      id,
      title: id,
      category,
      unit: 'count',
      source: 'loki',
      query: '{}',
    });
    const config = read({
      measures: [
        measure('incidents', 'loss-avoided'),
        measure('logins', 'adoption'),
        measure('signups', 'adoption'),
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

  it('names the key when a pillar binding names no known measure', () => {
    expect(() =>
      read({ pillars: { adoption: { headline: 'missing-measure' } } }),
    ).toThrow(
      /platformValue\.pillars\.adoption\.headline names 'missing-measure', which is not a built-in or configured measure/,
    );
  });

  it('names the key when a supporting measure belongs to another pillar', () => {
    expect(() =>
      read({
        pillars: {
          'time-saved': { supporting: ['template-runs'] },
        },
      }),
    ).toThrow(
      /platformValue\.pillars\.time-saved\.supporting\[0\] names 'template-runs', a measure of 'queue-avoided', not of 'time-saved'/,
    );
  });

  it('names the key when a headline measure belongs to another pillar', () => {
    expect(() =>
      read({
        pillars: { adoption: { headline: 'template-runs' } },
      }),
    ).toThrow(
      /platformValue\.pillars\.adoption\.headline names 'template-runs', a measure of 'queue-avoided', not of 'adoption'/,
    );
  });

  it('names the key when a pillar lists more than two supporting measures', () => {
    const measure = (id: string) => ({
      id,
      title: id,
      category: 'loss-avoided',
      unit: 'usd',
      source: 'loki',
      query: '{}',
    });
    expect(() =>
      read({
        measures: [measure('a'), measure('b'), measure('c')],
        pillars: {
          'loss-avoided': { supporting: ['a', 'b', 'c'] },
        },
      }),
    ).toThrow(
      /platformValue\.pillars\.loss-avoided\.supporting takes at most 2 measures, got 3/,
    );
  });

  it('names the key when one pillar binds the same measure twice', () => {
    expect(() =>
      read({
        pillars: {
          'queue-avoided': {
            headline: 'template-runs',
            supporting: ['template-runs'],
          },
        },
      }),
    ).toThrow(
      /platformValue\.pillars\.queue-avoided names 'template-runs' more than once/,
    );
  });

  it('names the key when a pillar key is not a category', () => {
    expect(() =>
      read({ pillars: { savings: { headline: 'time-saved' } } }),
    ).toThrow(
      /platformValue\.pillars\.savings must be one of time-saved, queue-avoided, loss-avoided, adoption/,
    );
  });
});
