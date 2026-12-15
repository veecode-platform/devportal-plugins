import { mockServices } from '@backstage/backend-test-utils';
import { JsonObject } from '@backstage/types';
import { readPlatformValueConfig } from './config';

function read(platformValue?: JsonObject) {
  return readPlatformValueConfig(
    mockServices.rootConfig({
      data: platformValue ? { platformValue } : {},
    }),
  );
}

describe('readPlatformValueConfig', () => {
  it('applies the defaults when nothing is configured', () => {
    const config = read();

    expect(config).toMatchObject({
      timeZone: 'UTC',
      lookbackDays: 7,
      backfillDays: 90,
      schedule: {
        frequency: { hours: 24 },
        timeout: { minutes: 30 },
        initialDelay: { minutes: 1 },
      },
      excludedUsers: [],
      excludedGroups: [],
      sources: {},
      measures: [],
      headlines: {
        'time-saved': 'time-saved',
        'queue-avoided': 'template-runs',
      },
    });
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

  it('defaults loss-avoided and adoption headlines to the first configured measure of each category', () => {
    const config = read({
      measures: [
        {
          id: 'incidents',
          title: 'a',
          category: 'loss-avoided',
          unit: 'usd',
          source: 'loki',
          query: '{}',
        },
        {
          id: 'logins',
          title: 'b',
          category: 'adoption',
          unit: 'people',
          source: 'loki',
          query: '{}',
        },
        {
          id: 'logins-2',
          title: 'c',
          category: 'adoption',
          unit: 'people',
          source: 'loki',
          query: '{}',
        },
      ],
    });

    expect(config.headlines).toEqual({
      'time-saved': 'time-saved',
      'queue-avoided': 'template-runs',
      'loss-avoided': 'incidents',
      adoption: 'logins',
    });
  });

  it('lets a configured headline name a built-in or a configured measure', () => {
    const config = read({
      measures: [
        {
          id: 'logins',
          title: 'b',
          category: 'adoption',
          unit: 'people',
          source: 'loki',
          query: '{}',
        },
      ],
      headlines: { 'queue-avoided': 'run-duration', adoption: 'logins' },
    });

    expect(config.headlines).toMatchObject({
      'queue-avoided': 'run-duration',
      adoption: 'logins',
    });
  });

  it('rejects a headline that names no known measure, naming the key', () => {
    expect(() => read({ headlines: { adoption: 'missing-measure' } })).toThrow(
      /platformValue\.headlines\.adoption names 'missing-measure'/,
    );
  });

  it('rejects a headline key that is not a category, naming the key', () => {
    expect(() => read({ headlines: { savings: 'template-runs' } })).toThrow(
      /platformValue\.headlines\.savings must be one of/,
    );
  });
});
