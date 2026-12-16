import {
  AuthService,
  BackstageCredentials,
  DiscoveryService,
  LoggerService,
} from '@backstage/backend-plugin-api';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import {
  Period,
  TIME_SAVED_ANNOTATION,
  TIME_SAVED_SOURCE_ANNOTATION,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { z } from 'zod/v3';
import { countRun, TERMINAL_RUN_STATUSES } from '../domain/counting';
import { markFilledLater, parseEstimateHours } from '../domain/estimate';
import { dayInZone } from '../domain/time';
import { raceRequest, requestSignal } from './request';
import {
  CollectedRun,
  KnownRun,
  TemplateRunCollector,
  UNKNOWN_CREATOR,
} from './types';

const SCAFFOLDER_ID = 'scaffolder';
const PAGE_SIZE = 100;
const MAX_PAGES = 200;
const MAX_EVENT_REQUESTS = 4;
const COMPLETION_EVENT_TYPES = ['completion', 'cancelled'];
const TEMPLATE_FIELDS = [
  'kind',
  'metadata.namespace',
  'metadata.name',
  'metadata.title',
  'metadata.annotations',
];
const USER_FIELDS = ['kind', 'metadata.namespace', 'metadata.name'];

const templateMetadataSchema = z.object({
  name: z.string().optional(),
  title: z.string().optional(),
  annotations: z.record(z.string(), z.string()).optional(),
});

const taskPageSchema = z.object({
  tasks: z.array(
    z.object({
      id: z.string(),
      status: z.string(),
      createdAt: z.string(),
      createdBy: z.string().nullish(),
      spec: z.object({
        templateInfo: z
          .object({
            entityRef: z.string().optional(),
            entity: z
              .object({ metadata: templateMetadataSchema.optional() })
              .optional(),
          })
          .optional(),
      }),
    }),
  ),
});

const taskEventsSchema = z.array(
  z.object({ type: z.string(), createdAt: z.string() }),
);

type TaskRecord = z.infer<typeof taskPageSchema>['tasks'][number];

interface Estimate {
  hours: number;
  source?: string;
}

export interface ScaffolderRunCollectorOptions {
  auth: AuthService;
  discovery: DiscoveryService;
  catalog: CatalogService;
  logger: LoggerService;
  /** IANA time zone that decides the day a run belongs to. */
  timeZone: string;
  /** Entity refs whose runs never count. */
  excludedUsers: string[];
  /** Entity refs of groups; the members of these groups never count. */
  excludedGroups: string[];
  fetchFn?: typeof fetch;
}

export class ScaffolderRunCollector implements TemplateRunCollector {
  private readonly options: ScaffolderRunCollectorOptions;
  private readonly fetchFn: typeof fetch;

  constructor(options: ScaffolderRunCollectorOptions) {
    this.options = options;
    this.fetchFn = options.fetchFn ?? fetch;
  }

  async collect(
    period: Period,
    known: ReadonlyMap<string, KnownRun>,
    signal: AbortSignal,
  ): Promise<CollectedRun[]> {
    const { auth, discovery, timeZone } = this.options;
    const credentials = await auth.getOwnServiceCredentials();
    const { token } = await auth.getPluginRequestToken({
      onBehalfOf: credentials,
      targetPluginId: SCAFFOLDER_ID,
    });
    const base = await discovery.getBaseUrl(SCAFFOLDER_ID);
    const excludedUsers = await this.excludedUserRefs(credentials, signal);

    const dated = (await this.listTasks(base, token, period, signal))
      .map(task => ({ task, day: dayInZone(task.createdAt, timeZone) }))
      .filter(({ day }) => day >= period.from && day <= period.to);

    const completedAt = await mapWithConcurrency(
      dated,
      MAX_EVENT_REQUESTS,
      ({ task }) =>
        this.completedAt(base, token, task, known.get(task.id), signal),
    );
    const templateRefs = [
      ...new Set(
        dated.flatMap(({ task }) => task.spec.templateInfo?.entityRef ?? []),
      ),
    ];
    const templates = await this.fetchTemplates(
      templateRefs,
      credentials,
      signal,
    );

    return dated.map(({ task, day }, index) => {
      const snapshot = task.spec.templateInfo?.entity?.metadata;
      const templateRef = task.spec.templateInfo?.entityRef ?? 'unknown';
      const template = templates.get(templateRef);
      const estimate = estimateOf(task, known.get(task.id), template);
      const createdBy = task.createdBy ?? UNKNOWN_CREATOR;
      const finishedAt = completedAt[index];
      return {
        taskId: task.id,
        templateRef,
        templateTitle:
          snapshot?.title ??
          snapshot?.name ??
          template?.metadata.title ??
          template?.metadata.name ??
          templateRef,
        createdBy,
        status: task.status,
        createdAt: task.createdAt,
        completedAt: finishedAt,
        durationMinutes: durationMinutes(task.createdAt, finishedAt),
        counting: countRun(
          { status: task.status, createdBy },
          estimate?.hours,
          excludedUsers,
        ),
        day,
        estimateHours: estimate?.hours,
        estimateSource: estimate?.source,
      };
    });
  }

  private async listTasks(
    base: string,
    token: string,
    period: Period,
    signal: AbortSignal,
  ): Promise<TaskRecord[]> {
    const { timeZone } = this.options;
    const tasksById = new Map<string, TaskRecord>();
    for (let page = 0; page < MAX_PAGES; page += 1) {
      signal.throwIfAborted();
      const url = `${base}/v2/tasks?order=desc:created_at&limit=${PAGE_SIZE}&offset=${
        page * PAGE_SIZE
      }`;
      const body = await getJson(
        this.fetchFn,
        url,
        token,
        taskPageSchema,
        'scaffolder task list',
        signal,
      );
      for (const task of body.tasks) {
        if (!tasksById.has(task.id)) {
          tasksById.set(task.id, task);
        }
      }
      if (
        body.tasks.length < PAGE_SIZE ||
        oldestDay(body.tasks, timeZone) < period.from
      ) {
        return [...tasksById.values()];
      }
    }
    // Returning the pages read would let the older days of the window pass as
    // collected days without runs.
    throw new Error(
      `the scaffolder holds more than ${
        MAX_PAGES * PAGE_SIZE
      } tasks inside the collection window; lower platformValue.backfillDays`,
    );
  }

  private async completedAt(
    base: string,
    token: string,
    task: TaskRecord,
    frozen: KnownRun | undefined,
    signal: AbortSignal,
  ): Promise<string | undefined> {
    signal.throwIfAborted();
    if (!TERMINAL_RUN_STATUSES.includes(task.status)) {
      return undefined;
    }
    if (frozen?.status === task.status && frozen.completedAt !== undefined) {
      return frozen.completedAt;
    }
    try {
      const events = await getJson(
        this.fetchFn,
        `${base}/v2/tasks/${task.id}/events`,
        token,
        taskEventsSchema,
        'scaffolder task events',
        signal,
      );
      const completions = events.filter(event =>
        COMPLETION_EVENT_TYPES.includes(event.type),
      );
      const completion = completions[completions.length - 1];
      if (completion) {
        return completion.createdAt;
      }
      const lastEvent = events[events.length - 1];
      if (lastEvent === undefined) {
        return undefined;
      }
      this.options.logger.debug(
        'Scaffolder task has no completion event; its last event is taken as the finish time',
        { taskId: task.id, lastEvent: lastEvent.type },
      );
      return lastEvent.createdAt;
    } catch (error) {
      // An aborted collection stops here. Storing the task without its finish
      // time would keep that gap after the collection that caused it.
      signal.throwIfAborted();
      this.options.logger.warn(
        'Could not read when a scaffolder task finished',
        { taskId: task.id, error: errorMessage(error) },
      );
      return undefined;
    }
  }

  private async excludedUserRefs(
    credentials: BackstageCredentials,
    signal: AbortSignal,
  ): Promise<Set<string>> {
    const { catalog, excludedUsers, excludedGroups } = this.options;
    const members = await Promise.all(
      excludedGroups.map(async groupRef => {
        const { items } = await raceRequest(
          catalog.getEntities(
            {
              filter: { kind: 'User', 'relations.memberof': groupRef },
              fields: USER_FIELDS,
            },
            { credentials },
          ),
          signal,
        );
        return items.map(user => stringifyEntityRef(user));
      }),
    );
    signal.throwIfAborted();
    return new Set(
      [...excludedUsers, ...members.flat()].map(ref => ref.toLowerCase()),
    );
  }

  private async fetchTemplates(
    refs: string[],
    credentials: BackstageCredentials,
    signal: AbortSignal,
  ): Promise<Map<string, Entity>> {
    const templates = new Map<string, Entity>();
    if (refs.length === 0) {
      return templates;
    }
    const { items } = await raceRequest(
      this.options.catalog.getEntitiesByRefs(
        { entityRefs: refs, fields: TEMPLATE_FIELDS },
        { credentials },
      ),
      signal,
    );
    signal.throwIfAborted();
    refs.forEach((ref, index) => {
      const entity = items[index];
      if (entity) {
        templates.set(ref, entity);
      }
    });
    return templates;
  }
}

/**
 * A stored run keeps the estimate it has. A new run takes the estimate from the
 * template it started with, and only a run without that copy reads the current
 * template. A stored run without an estimate takes the current template's, and
 * its source is marked as filled later.
 */
function estimateOf(
  task: TaskRecord,
  frozen: KnownRun | undefined,
  template: Entity | undefined,
): Estimate | undefined {
  if (frozen?.estimateHours !== undefined) {
    return { hours: frozen.estimateHours, source: frozen.estimateSource };
  }
  if (frozen === undefined) {
    const snapshot = task.spec.templateInfo?.entity?.metadata;
    if (snapshot !== undefined) {
      return estimateFromAnnotations(snapshot.annotations);
    }
    return estimateFromAnnotations(template?.metadata.annotations);
  }
  const current = estimateFromAnnotations(template?.metadata.annotations);
  if (current === undefined) {
    return undefined;
  }
  return { hours: current.hours, source: markFilledLater(current.source) };
}

function estimateFromAnnotations(
  annotations: Record<string, string> | undefined,
): Estimate | undefined {
  const hours = parseEstimateHours(annotations?.[TIME_SAVED_ANNOTATION]);
  if (hours === undefined) {
    return undefined;
  }
  return { hours, source: annotations?.[TIME_SAVED_SOURCE_ANNOTATION] };
}

function durationMinutes(
  createdAt: string,
  completedAt: string | undefined,
): number | undefined {
  if (completedAt === undefined) {
    return undefined;
  }
  const minutes = (Date.parse(completedAt) - Date.parse(createdAt)) / 60000;
  return Math.round(minutes * 10) / 10;
}

function oldestDay(tasks: TaskRecord[], timeZone: string): string {
  return tasks
    .map(task => dayInZone(task.createdAt, timeZone))
    .reduce((oldest, day) => (day < oldest ? day : oldest));
}

async function getJson<T>(
  fetchFn: typeof fetch,
  url: string,
  token: string,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  what: string,
  signal: AbortSignal,
): Promise<T> {
  const response = await fetchFn(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: requestSignal(signal),
  });
  if (!response.ok) {
    throw new Error(`${what} answered HTTP ${response.status}`);
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error(`${what} did not return JSON`);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map(issue => `${issue.path.join('.')} ${issue.message}`)
      .join('; ');
    throw new Error(`${what} has an unexpected shape: ${problems}`);
  }
  return parsed.data;
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  mapper: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await mapper(items[index]);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => worker()),
  );
  return results;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
