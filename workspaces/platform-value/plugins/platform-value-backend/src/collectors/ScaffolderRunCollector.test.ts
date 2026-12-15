import { mockServices } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import {
  Period,
  TIME_SAVED_ANNOTATION,
  TIME_SAVED_SOURCE_ANNOTATION,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { ScaffolderRunCollector } from './ScaffolderRunCollector';
import { KnownRun } from './types';

const BASE = 'http://localhost:0/api/scaffolder';
const PAGE_SIZE = 100;
const PERIOD: Period = { from: '2026-12-14', to: '2026-12-14' };
const SHIP = 'template:default/ship-service';
const SIGNAL = new AbortController().signal;

type Reply = { status?: number; body: unknown };

interface TaskFixture {
  id: string;
  status?: string;
  createdAt: string;
  createdBy?: string | null;
  templateRef?: string;
  snapshot?: {
    name?: string;
    title?: string;
    annotations?: Record<string, string>;
  };
}

interface ScaffolderFixture {
  /** Task pages by index; page n is requested with offset n * 100. */
  pages?: TaskFixture[][];
  /** Event lists by task id; a task without an entry has no events. */
  events?: Record<string, unknown[]>;
  /** Replies that take precedence over the fixture for a matching request. */
  override?: (url: URL) => Promise<Reply | undefined> | Reply | undefined;
}

function taskBody(task: TaskFixture) {
  return {
    id: task.id,
    status: task.status ?? 'completed',
    createdAt: task.createdAt,
    createdBy:
      task.createdBy === undefined ? 'user:default/ana' : task.createdBy,
    spec: {
      templateInfo: {
        entityRef: task.templateRef ?? SHIP,
        entity: task.snapshot ? { metadata: task.snapshot } : undefined,
      },
    },
  };
}

function openTasks(prefix: string, count: number): TaskFixture[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `${prefix}-${index}`,
    status: 'open',
    createdAt: '2026-12-14T10:00:00Z',
  }));
}

function template(
  name: string,
  metadata: { title?: string; annotations?: Record<string, string> } = {},
): Entity {
  return {
    apiVersion: 'scaffolder.backstage.io/v1beta3',
    kind: 'Template',
    metadata: { name, namespace: 'default', ...metadata },
    spec: { type: 'service', owner: 'platform-team', steps: [] },
  };
}

const shipService = template('ship-service', {
  title: 'Ship a service',
  annotations: {
    [TIME_SAVED_ANNOTATION]: 'PT45H',
    [TIME_SAVED_SOURCE_ANNOTATION]: 'platform-team',
  },
});

function user(name: string, groups: string[] = []): Entity {
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'User',
    metadata: { name, namespace: 'default' },
    spec: { profile: { displayName: name } },
    relations: groups.map(group => ({
      type: 'memberOf',
      targetRef: `group:default/${group}`,
      target: { kind: 'group', namespace: 'default', name: group },
    })),
  };
}

function setup(
  fixture: ScaffolderFixture = {},
  options: {
    catalogEntities?: Entity[];
    catalog?: CatalogService;
    timeZone?: string;
    excludedUsers?: string[];
    excludedGroups?: string[];
  } = {},
) {
  const requests: Array<{ url: URL; authorization: string | null }> = [];
  const fetchFn: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    requests.push({
      url,
      authorization: new Headers(init?.headers).get('Authorization'),
    });
    const reply = (await fixture.override?.(url)) ?? defaultReply(url, fixture);
    // Like fetch, a request whose signal aborts while it is in flight rejects.
    init?.signal?.throwIfAborted();
    return new Response(JSON.stringify(reply.body), {
      status: reply.status ?? 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  const logger = {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    child: jest.fn(),
  };
  const auth = mockServices.auth();
  const tokenSpy = jest.spyOn(auth, 'getPluginRequestToken');
  const collector = new ScaffolderRunCollector({
    auth,
    discovery: mockServices.discovery(),
    catalog:
      options.catalog ??
      catalogServiceMock({
        entities: options.catalogEntities ?? [shipService],
      }),
    logger,
    timeZone: options.timeZone ?? 'UTC',
    excludedUsers: options.excludedUsers ?? [],
    excludedGroups: options.excludedGroups ?? [],
    fetchFn,
  });
  return { collector, requests, logger, tokenSpy };
}

function defaultReply(url: URL, fixture: ScaffolderFixture): Reply {
  if (url.pathname === '/api/scaffolder/v2/tasks') {
    const page = Number(url.searchParams.get('offset')) / PAGE_SIZE;
    return { body: { tasks: (fixture.pages?.[page] ?? []).map(taskBody) } };
  }
  const events = /^\/api\/scaffolder\/v2\/tasks\/([^/]+)\/events$/.exec(
    url.pathname,
  );
  if (events) {
    return { body: fixture.events?.[events[1]] ?? [] };
  }
  return { status: 404, body: { error: 'not found' } };
}

function eventPaths(requests: Array<{ url: URL }>): string[] {
  return requests
    .map(request => request.url.pathname)
    .filter(path => path.endsWith('/events'))
    .sort();
}

const delay = (ms: number) =>
  new Promise<void>(resolve => setTimeout(resolve, ms));

describe('ScaffolderRunCollector', () => {
  describe('reading the task list', () => {
    it('requests the newest tasks first and authenticates for the scaffolder', async () => {
      const { collector, requests, tokenSpy } = setup({
        pages: [[{ id: 'one', createdAt: '2026-12-14T10:00:00Z' }]],
      });

      await collector.collect(PERIOD, new Map(), SIGNAL);

      expect(requests[0].url.origin + requests[0].url.pathname).toBe(
        `${BASE}/v2/tasks`,
      );
      expect(Object.fromEntries(requests[0].url.searchParams)).toEqual({
        order: 'desc:created_at',
        limit: '100',
        offset: '0',
      });
      expect(tokenSpy).toHaveBeenCalledWith(
        expect.objectContaining({ targetPluginId: 'scaffolder' }),
      );
      expect(requests[0].authorization).toMatch(/^Bearer .+/);
    });

    it('stops paging at the first page whose oldest task is before the period', async () => {
      const { collector, requests, logger } = setup({
        pages: [
          [
            ...openTasks('recent', 99),
            { id: 'older', status: 'open', createdAt: '2026-12-13T23:00:00Z' },
          ],
          openTasks('never-read', 100),
        ],
      });

      const runs = await collector.collect(PERIOD, new Map(), SIGNAL);

      expect(requests.map(r => r.url.searchParams.get('offset'))).toEqual([
        '0',
      ]);
      expect(runs).toHaveLength(99);
      expect(runs.map(run => run.taskId)).not.toContain('older');
      expect(logger.warn).not.toHaveBeenCalled();
    });

    it('keeps reading while pages are full and stops at the first short page', async () => {
      const { collector, requests } = setup({
        pages: [openTasks('full', 100), openTasks('short', 2)],
      });

      const runs = await collector.collect(PERIOD, new Map(), SIGNAL);

      expect(requests.map(r => r.url.searchParams.get('offset'))).toEqual([
        '0',
        '100',
      ]);
      expect(runs).toHaveLength(102);
    });

    it('counts a task once when offset paging returns it on two pages', async () => {
      const { collector, requests } = setup({
        pages: [
          openTasks('p', PAGE_SIZE),
          [
            { id: 'p-99', status: 'open', createdAt: '2026-12-14T10:00:00Z' },
            { id: 'late', status: 'open', createdAt: '2026-12-14T09:00:00Z' },
          ],
        ],
      });

      const runs = await collector.collect(PERIOD, new Map(), SIGNAL);

      expect(requests.map(r => r.url.searchParams.get('offset'))).toEqual([
        '0',
        '100',
      ]);
      expect(
        runs.map(run => run.taskId).filter(id => id === 'p-99'),
      ).toHaveLength(1);
      expect(runs).toHaveLength(PAGE_SIZE + 1);
    });

    it('fails instead of returning a window it could not read to the start', async () => {
      const pages = Array.from({ length: 200 }, (_, page) =>
        openTasks(`page-${page}`, PAGE_SIZE),
      );
      const { collector, requests } = setup({ pages });

      await expect(
        collector.collect(PERIOD, new Map(), SIGNAL),
      ).rejects.toThrow(/more than 20000 tasks inside the collection window/);
      expect(requests).toHaveLength(200);
    });

    it('fails with a clear error when a page does not match the expected shape', async () => {
      const { collector } = setup({
        override: url =>
          url.pathname === '/api/scaffolder/v2/tasks'
            ? { body: { tasks: [{ id: 'broken' }] } }
            : undefined,
      });

      await expect(
        collector.collect(PERIOD, new Map(), SIGNAL),
      ).rejects.toThrow(/scaffolder task list has an unexpected shape/);
    });

    it('fails the collection when the task list answers with an HTTP error', async () => {
      const { collector } = setup({
        override: url =>
          url.pathname === '/api/scaffolder/v2/tasks'
            ? { status: 503, body: {} }
            : undefined,
      });

      await expect(
        collector.collect(PERIOD, new Map(), SIGNAL),
      ).rejects.toThrow('scaffolder task list answered HTTP 503');
    });
  });

  describe('day of a run', () => {
    it('assigns each run the day it started in the configured time zone', async () => {
      const { collector } = setup(
        {
          pages: [
            [
              {
                id: 'late-evening',
                status: 'open',
                createdAt: '2026-12-15T01:30:00Z',
              },
              {
                id: 'next-morning',
                status: 'open',
                createdAt: '2026-12-15T04:00:00Z',
              },
              {
                id: 'before-midnight-utc',
                status: 'open',
                createdAt: '2026-12-14T02:59:00Z',
              },
            ],
          ],
        },
        { timeZone: 'America/Sao_Paulo' },
      );

      const runs = await collector.collect(PERIOD, new Map(), SIGNAL);

      expect(runs.map(run => [run.taskId, run.day])).toEqual([
        ['late-evening', '2026-12-14'],
      ]);
    });
  });

  describe('completion time', () => {
    it('reads events only for finished tasks and reuses a completion time already known', async () => {
      const { collector, requests } = setup({
        pages: [
          [
            { id: 'done', createdAt: '2026-12-14T10:00:00Z' },
            {
              id: 'cancelled-run',
              status: 'cancelled',
              createdAt: '2026-12-14T10:00:00Z',
            },
            {
              id: 'open-run',
              status: 'open',
              createdAt: '2026-12-14T10:00:00Z',
            },
            {
              id: 'processing-run',
              status: 'processing',
              createdAt: '2026-12-14T10:00:00Z',
            },
            {
              id: 'known-failed',
              status: 'failed',
              createdAt: '2026-12-14T10:00:00Z',
            },
          ],
        ],
        events: {
          done: [{ type: 'completion', createdAt: '2026-12-14T10:30:00Z' }],
          'cancelled-run': [
            { type: 'cancelled', createdAt: '2026-12-14T10:20:00Z' },
          ],
        },
      });
      const known = new Map<string, KnownRun>([
        [
          'known-failed',
          {
            status: 'failed',
            completedAt: '2026-12-14T10:05:00Z',
          },
        ],
      ]);

      const runs = await collector.collect(PERIOD, known, SIGNAL);

      expect(eventPaths(requests)).toEqual([
        '/api/scaffolder/v2/tasks/cancelled-run/events',
        '/api/scaffolder/v2/tasks/done/events',
      ]);
      expect(runs.find(run => run.taskId === 'known-failed')?.completedAt).toBe(
        '2026-12-14T10:05:00Z',
      );
      expect(runs.find(run => run.taskId === 'open-run')?.completedAt).toBe(
        undefined,
      );
    });

    it('takes the last completion event and computes the duration in minutes', async () => {
      const { collector } = setup({
        pages: [
          [
            { id: 'done', createdAt: '2026-12-14T10:00:00Z' },
            {
              id: 'cancelled-run',
              status: 'cancelled',
              createdAt: '2026-12-14T10:00:00Z',
            },
          ],
        ],
        events: {
          done: [
            { type: 'log', createdAt: '2026-12-14T10:01:00Z' },
            { type: 'completion', createdAt: '2026-12-14T10:30:00Z' },
            { type: 'log', createdAt: '2026-12-14T10:31:00Z' },
            { type: 'completion', createdAt: '2026-12-14T10:45:30Z' },
          ],
          'cancelled-run': [
            { type: 'cancelled', createdAt: '2026-12-14T10:20:00Z' },
          ],
        },
      });

      const runs = await collector.collect(PERIOD, new Map(), SIGNAL);

      expect(runs.find(run => run.taskId === 'done')).toMatchObject({
        completedAt: '2026-12-14T10:45:30Z',
        durationMinutes: 45.5,
      });
      expect(runs.find(run => run.taskId === 'cancelled-run')).toMatchObject({
        completedAt: '2026-12-14T10:20:00Z',
        durationMinutes: 20,
      });
    });

    it('keeps the run without a completion time when its events cannot be read', async () => {
      const { collector, logger } = setup({
        pages: [[{ id: 'done', createdAt: '2026-12-14T10:00:00Z' }]],
        override: url =>
          url.pathname.endsWith('/events')
            ? { status: 500, body: { error: 'boom' } }
            : undefined,
      });

      const runs = await collector.collect(PERIOD, new Map(), SIGNAL);

      expect(runs).toHaveLength(1);
      expect(runs[0]).toMatchObject({
        taskId: 'done',
        counting: { counted: true, estimateHours: 45 },
      });
      expect(runs[0].completedAt).toBeUndefined();
      expect(runs[0].durationMinutes).toBeUndefined();
      expect(logger.warn).toHaveBeenCalledWith(
        'Could not read when a scaffolder task finished',
        expect.objectContaining({ taskId: 'done' }),
      );
    });

    it('takes the last event as the finish time when a finished task has no completion event', async () => {
      const { collector, requests, logger } = setup({
        pages: [
          [
            {
              id: 'quiet-failure',
              status: 'failed',
              createdAt: '2026-12-14T10:00:00Z',
            },
          ],
        ],
        events: {
          'quiet-failure': [
            { type: 'log', createdAt: '2026-12-14T10:10:00Z' },
            { type: 'log', createdAt: '2026-12-14T10:25:00Z' },
          ],
        },
      });

      const [run] = await collector.collect(PERIOD, new Map(), SIGNAL);

      expect(run).toMatchObject({
        completedAt: '2026-12-14T10:25:00Z',
        durationMinutes: 25,
      });
      expect(logger.debug).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ taskId: 'quiet-failure' }),
      );
      expect(eventPaths(requests)).toHaveLength(1);
    });

    it('does not read the events of a finished task again once its finish time is stored', async () => {
      const first = setup({
        pages: [
          [
            {
              id: 'quiet-failure',
              status: 'failed',
              createdAt: '2026-12-14T10:00:00Z',
            },
          ],
        ],
        events: {
          'quiet-failure': [{ type: 'log', createdAt: '2026-12-14T10:25:00Z' }],
        },
      });
      const [stored] = await first.collector.collect(PERIOD, new Map(), SIGNAL);
      const known = new Map<string, KnownRun>([
        [
          'quiet-failure',
          { status: stored.status, completedAt: stored.completedAt },
        ],
      ]);

      const [again] = await first.collector.collect(PERIOD, known, SIGNAL);

      expect(again.completedAt).toBe('2026-12-14T10:25:00Z');
      expect(eventPaths(first.requests)).toHaveLength(1);
    });

    it('leaves the finish time undefined when a finished task has no events at all', async () => {
      const { collector, requests } = setup({
        pages: [
          [
            {
              id: 'silent',
              status: 'failed',
              createdAt: '2026-12-14T10:00:00Z',
            },
          ],
        ],
      });

      const [run] = await collector.collect(PERIOD, new Map(), SIGNAL);

      expect(run.completedAt).toBeUndefined();
      expect(run.durationMinutes).toBeUndefined();
      expect(eventPaths(requests)).toHaveLength(1);
    });

    it('reads at most four event lists at once', async () => {
      let inFlight = 0;
      let maxInFlight = 0;
      const pages = [
        Array.from({ length: 10 }, (_, index) => ({
          id: `c-${index}`,
          createdAt: '2026-12-14T10:00:00Z',
        })),
      ];
      const { collector, requests } = setup({
        pages,
        override: async url => {
          if (!url.pathname.endsWith('/events')) {
            return undefined;
          }
          inFlight += 1;
          maxInFlight = Math.max(maxInFlight, inFlight);
          await delay(5);
          inFlight -= 1;
          return undefined;
        },
      });

      await collector.collect(PERIOD, new Map(), SIGNAL);

      expect(eventPaths(requests)).toHaveLength(10);
      expect(maxInFlight).toBe(4);
    });
  });

  describe('estimate', () => {
    it('keeps the estimate frozen at first collection over the current ones', async () => {
      const { collector } = setup({
        pages: [
          [
            {
              id: 'run-frozen',
              createdAt: '2026-12-14T10:00:00Z',
              snapshot: {
                annotations: {
                  [TIME_SAVED_ANNOTATION]: 'PT30H',
                  [TIME_SAVED_SOURCE_ANNOTATION]: 'snapshot-owner',
                },
              },
            },
          ],
        ],
      });
      const known = new Map<string, KnownRun>([
        [
          'run-frozen',
          {
            status: 'completed',
            completedAt: '2026-12-14T10:30:00Z',
            estimateHours: 20,
            estimateSource: 'frozen-owner',
          },
        ],
      ]);

      const [run] = await collector.collect(PERIOD, known, SIGNAL);

      expect(run.counting).toEqual({ counted: true, estimateHours: 20 });
      expect(run.estimateSource).toBe('frozen-owner');
    });

    it('records the estimate of every run, counted or not, with its source', async () => {
      const { collector } = setup({
        pages: [
          [
            {
              id: 'by-snapshot',
              status: 'failed',
              createdAt: '2026-12-14T10:00:00Z',
              snapshot: {
                annotations: {
                  [TIME_SAVED_ANNOTATION]: 'PT30H',
                  [TIME_SAVED_SOURCE_ANNOTATION]: 'snapshot-owner',
                },
              },
            },
            {
              id: 'by-catalog',
              status: 'processing',
              createdAt: '2026-12-14T10:00:00Z',
            },
            {
              id: 'plain',
              status: 'processing',
              createdAt: '2026-12-14T10:00:00Z',
              templateRef: 'template:default/plain',
            },
          ],
        ],
      });

      const runs = await collector.collect(PERIOD, new Map(), SIGNAL);
      const byId = Object.fromEntries(runs.map(run => [run.taskId, run]));

      expect(byId['by-snapshot']).toMatchObject({
        counting: { counted: false, reason: 'not-completed' },
        estimateHours: 30,
        estimateSource: 'snapshot-owner',
      });
      expect(byId['by-catalog']).toMatchObject({
        counting: { counted: false, reason: 'not-completed' },
        estimateHours: 45,
        estimateSource: 'platform-team',
      });
      expect(byId.plain.estimateHours).toBeUndefined();
    });

    it('uses the estimate copied into the run before the current template', async () => {
      const { collector } = setup({
        pages: [
          [
            {
              id: 'run-copied',
              createdAt: '2026-12-14T10:00:00Z',
              snapshot: {
                title: 'Ship a service (at run time)',
                annotations: {
                  [TIME_SAVED_ANNOTATION]: 'PT30H',
                  [TIME_SAVED_SOURCE_ANNOTATION]: 'snapshot-owner',
                },
              },
            },
          ],
        ],
      });

      const [run] = await collector.collect(PERIOD, new Map(), SIGNAL);

      expect(run.counting).toEqual({ counted: true, estimateHours: 30 });
      expect(run.estimateSource).toBe('snapshot-owner');
      expect(run.templateTitle).toBe('Ship a service (at run time)');
    });

    it('falls back to the current template in the catalog when the run has no estimate', async () => {
      const { collector } = setup({
        pages: [[{ id: 'run-current', createdAt: '2026-12-14T10:00:00Z' }]],
      });

      const [run] = await collector.collect(PERIOD, new Map(), SIGNAL);

      expect(run).toMatchObject({
        templateRef: SHIP,
        templateTitle: 'Ship a service',
        counting: { counted: true, estimateHours: 45 },
        estimateSource: 'platform-team',
      });
    });

    it('does not take the current template estimate when the run snapshot has none', async () => {
      const { collector } = setup({
        pages: [
          [
            {
              id: 'run-snapshot',
              createdAt: '2026-12-14T10:00:00Z',
              snapshot: { title: 'Ship a service' },
            },
          ],
        ],
      });

      const [run] = await collector.collect(PERIOD, new Map(), SIGNAL);

      expect(run.counting).toEqual({ counted: false, reason: 'no-estimate' });
      expect(run.estimateHours).toBeUndefined();
    });

    it('keeps a stored run without an estimate when its template gains one later', async () => {
      const fixture: ScaffolderFixture = {
        pages: [
          [
            {
              id: 'run-later',
              createdAt: '2026-12-14T10:00:00Z',
              snapshot: { title: 'Ship a service' },
            },
          ],
        ],
        events: {
          'run-later': [
            { type: 'completion', createdAt: '2026-12-14T10:30:00Z' },
          ],
        },
      };
      const before = setup(fixture, {
        catalogEntities: [
          template('ship-service', { title: 'Ship a service' }),
        ],
      });
      const [stored] = await before.collector.collect(
        PERIOD,
        new Map(),
        SIGNAL,
      );
      expect(stored.estimateHours).toBeUndefined();

      // The run is read again without its snapshot, so only the stored estimate can keep it without one.
      const after = setup(
        {
          pages: [[{ id: 'run-later', createdAt: '2026-12-14T10:00:00Z' }]],
          events: fixture.events,
        },
        { catalogEntities: [shipService] },
      );
      const known = new Map<string, KnownRun>([
        [
          stored.taskId,
          {
            status: stored.status,
            completedAt: stored.completedAt,
            estimateHours: stored.estimateHours,
            estimateSource: stored.estimateSource,
          },
        ],
      ]);
      const [again] = await after.collector.collect(PERIOD, known, SIGNAL);

      expect(again.counting).toEqual({ counted: false, reason: 'no-estimate' });
      expect(again.estimateHours).toBeUndefined();
    });

    it('reports no-estimate for a template that carries no time-saved annotation', async () => {
      const { collector } = setup(
        {
          pages: [
            [
              {
                id: 'run-plain',
                createdAt: '2026-12-14T10:00:00Z',
                templateRef: 'template:default/plain',
              },
            ],
          ],
        },
        { catalogEntities: [template('plain', { title: 'Plain template' })] },
      );

      const [run] = await collector.collect(PERIOD, new Map(), SIGNAL);

      expect(run).toMatchObject({
        templateTitle: 'Plain template',
        counting: { counted: false, reason: 'no-estimate' },
      });
      expect(run.estimateSource).toBeUndefined();
    });
  });

  describe('abort', () => {
    it('stops the collection when the signal aborts while a task events are read', async () => {
      const controller = new AbortController();
      const { collector } = setup({
        pages: [[{ id: 'run-1', createdAt: '2026-12-14T10:00:00Z' }]],
        override: url => {
          if (url.pathname.endsWith('/events')) {
            controller.abort();
          }
          return undefined;
        },
      });

      await expect(
        collector.collect(PERIOD, new Map(), controller.signal),
      ).rejects.toThrow(/aborted/);
    });

    it.each([
      ['the excluded groups', 'getEntities' as const],
      ['the templates of the runs', 'getEntitiesByRefs' as const],
    ])(
      'ends the collection once its signal aborts while the catalog has not answered for %s',
      async (_what, method) => {
        const catalog = Object.assign(
          catalogServiceMock({ entities: [shipService] }),
          { [method]: () => new Promise<never>(() => {}) },
        ) as CatalogService;
        const { collector } = setup(
          { pages: [[{ id: 'run-1', createdAt: '2026-12-14T10:00:00Z' }]] },
          { catalog, excludedGroups: ['group:default/platform-team'] },
        );
        const controller = new AbortController();

        const collection = collector
          .collect(PERIOD, new Map(), controller.signal)
          .then(
            () => 'resolved',
            (error: Error) => error.message,
          );
        await delay(10);
        controller.abort();

        await expect(collection).resolves.toMatch(/aborted/);
      },
    );

    it('sends no request once the collection is aborted', async () => {
      const { collector, requests } = setup({
        pages: [[{ id: 'run-1', createdAt: '2026-12-14T10:00:00Z' }]],
      });
      const aborted = new AbortController();
      aborted.abort();

      await expect(
        collector.collect(PERIOD, new Map(), aborted.signal),
      ).rejects.toThrow(/aborted/);
      expect(requests).toEqual([]);
    });
  });

  describe('counting', () => {
    it('does not count runs by excluded users or by members of excluded groups', async () => {
      const { collector } = setup(
        {
          pages: [
            [
              {
                id: 'by-ana',
                createdBy: 'user:default/ana',
                createdAt: '2026-12-14T10:00:00Z',
              },
              {
                id: 'by-bot',
                createdBy: 'user:default/bot',
                createdAt: '2026-12-14T10:00:00Z',
              },
              {
                id: 'by-bob',
                createdBy: 'user:default/bob',
                createdAt: '2026-12-14T10:00:00Z',
              },
            ],
          ],
        },
        {
          catalogEntities: [
            shipService,
            user('ana', ['platform-team']),
            user('bob'),
            user('bot'),
          ],
          excludedUsers: ['user:default/bot'],
          excludedGroups: ['group:default/platform-team'],
        },
      );

      const runs = await collector.collect(PERIOD, new Map(), SIGNAL);
      const countingById = Object.fromEntries(
        runs.map(run => [run.taskId, run.counting]),
      );

      expect(countingById).toEqual({
        'by-ana': { counted: false, reason: 'excluded-user' },
        'by-bot': { counted: false, reason: 'excluded-user' },
        'by-bob': { counted: true, estimateHours: 45 },
      });
    });

    it('does not count failed runs, and counts a completed run as the contrast', async () => {
      const { collector } = setup({
        pages: [
          [
            {
              id: 'failed',
              status: 'failed',
              createdAt: '2026-12-14T10:00:00Z',
            },
            {
              id: 'completed',
              status: 'completed',
              createdAt: '2026-12-14T10:00:00Z',
            },
          ],
        ],
      });

      const runs = await collector.collect(PERIOD, new Map(), SIGNAL);

      expect(runs.find(run => run.taskId === 'failed')?.counting).toEqual({
        counted: false,
        reason: 'not-completed',
      });
      expect(runs.find(run => run.taskId === 'completed')?.counting).toEqual({
        counted: true,
        estimateHours: 45,
      });
    });

    it('records a run without a creator as created by unknown', async () => {
      const { collector } = setup({
        pages: [
          [
            {
              id: 'anonymous',
              createdBy: null,
              createdAt: '2026-12-14T10:00:00Z',
            },
          ],
        ],
      });

      const [run] = await collector.collect(PERIOD, new Map(), SIGNAL);

      expect(run.createdBy).toBe('unknown');
      expect(run.counting).toEqual({ counted: true, estimateHours: 45 });
    });
  });
});
