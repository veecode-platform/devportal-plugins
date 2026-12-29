import type { LoggerService } from '@backstage/backend-plugin-api';
import { ServiceUnavailableError } from '@backstage/errors';
import type { AppLogsSettings } from './config';
import { withAppName } from './config';
import type { Period } from './window';

/** Longest line taken from Loki. It fits a long stack with all its causes. */
export const MAX_LINE_LENGTH = 64_000;
/** Tried in turn when the lines asked for are larger than one answer may be. */
const SMALLER_LIMITS = [200, 20];
const TOO_LARGE = Symbol('too large');
const MAX_QUEUE_WAIT_MS = 15_000;
/** Containers of one app whose lines are counted. Labels can be forged, and each name costs memory. */
const MAX_SERIES = 40;
/** The value of a Kubernetes label. */
export const LABEL_VALUE = /^[A-Za-z0-9](?:[-A-Za-z0-9_.]{0,61}[A-Za-z0-9])?$/;
const POD_PATTERN = /^[a-z0-9](?:[-a-z0-9.]{0,251}[a-z0-9])?$/;

/** What each label of the configuration says of a line. */
const LABEL_NAMES = {
  pieceLabel: 'piece',
  containerLabel: 'container',
  podLabel: 'pod',
};
const NOT_COUNTED =
  ' Until then, an error that the app writes in them is shown and not counted as a problem.';

export type FetchFunction = typeof globalThis.fetch;

export interface LogLine {
  /** Milliseconds since the epoch. */
  time: number;
  text: string;
  /** Undefined when Loki does not have the label that names it. */
  resource?: string;
  /** Undefined when Loki does not have the label that names it. */
  container?: string;
  pod: string;
}

export interface Lines {
  lines: LogLine[];
  /**
   * Set when Loki had more than one answer may carry: from this time on, every
   * line is there. Before it, some may be missing between two that were read.
   */
  wholeFrom?: number;
}

export interface CountSeries {
  resource?: string;
  /** End of each bucket, in milliseconds, and the lines in it. */
  points: Array<{ time: number; count: number }>;
}

export interface LineQuery {
  app: string;
  period: Period;
  limit: number;
  /** Regular expressions: the line matches one of `any` and none of `none`. */
  any?: string[];
  none?: string[];
  /** Literal text, upper and lower case alike. */
  text?: string;
}

/** Loki gave no answer that can be read, or refused the query with this HTTP status. */
export class LokiRefusal extends Error {
  constructor(readonly status: number | undefined, options?: ErrorOptions) {
    super(
      status
        ? `Loki answered with status ${status}`
        : 'Loki gave no answer that can be read',
      options,
    );
    this.name = 'LokiRefusal';
  }
}

/** Runs at most `size` tasks at a time; the others wait in line for a while. */
export class Slots {
  private free: number;
  private readonly waiting: Array<{ start: () => void }> = [];

  constructor(size: number) {
    this.free = size;
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    await this.take();
    try {
      return await task();
    } finally {
      const next = this.waiting.shift();
      if (next) {
        next.start();
      } else {
        this.free += 1;
      }
    }
  }

  private async take(): Promise<void> {
    if (this.free > 0) {
      this.free -= 1;
      return;
    }
    await new Promise<void>((resolve, reject) => {
      const turn = { start: resolve };
      const timer = setTimeout(() => {
        this.waiting.splice(this.waiting.indexOf(turn), 1);
        reject(
          new ServiceUnavailableError(
            'Many people are reading logs now. Call again in about a minute.',
          ),
        );
      }, MAX_QUEUE_WAIT_MS);
      turn.start = () => {
        clearTimeout(timer);
        resolve();
      };
      this.waiting.push(turn);
    });
  }
}

export class LokiClient {
  private readonly slots: Slots;
  private readonly missingLabels = new Set<string>();

  constructor(
    private readonly settings: Pick<AppLogsSettings, 'loki' | 'app'>,
    private readonly fetch: FetchFunction,
    private readonly logger: LoggerService,
  ) {
    this.slots = new Slots(settings.loki.maxConcurrentQueries);
  }

  /** The newest lines of the period. Asks for fewer when they do not fit in one answer. */
  async lines(query: LineQuery): Promise<Lines> {
    const filters = [
      ...(query.any?.length ? [anyOf(query.any)] : []),
      ...(query.none ?? []).map(pattern => `!~ ${quoted(pattern)}`),
      ...(query.text
        ? [`|~ ${quoted(`(?i)${escapedRegex(query.text)}`)}`]
        : []),
      `| line_format "{{ __line__ | trunc ${MAX_LINE_LENGTH} }}"`,
    ];
    for (const limit of [query.limit, ...SMALLER_LIMITS]) {
      const body = await this.read({
        query: `${this.selector(query.app)} ${filters.join(' ')}`,
        start: nanoseconds(query.period.from),
        end: nanoseconds(query.period.to),
        limit: String(limit),
        direction: 'backward',
      });
      if (body !== TOO_LARGE) {
        const lines = this.linesOf(body).sort((x, y) => x.time - y.time);
        const given = resultOf(body)
          .map(({ values }) => values)
          .filter(values => values.length > 0);
        if (limit === query.limit && given.flat().length < limit) {
          return { lines };
        }
        // Loki may end each stream at another time, and only from the latest of
        // them on is none missing.
        const ends = given.map(values =>
          millisecond(values[values.length - 1][0]),
        );
        return {
          lines,
          wholeFrom: ends.length > 0 ? Math.max(...ends) : query.period.to,
        };
      }
    }
    throw new LokiRefusal(undefined);
  }

  private linesOf(body: unknown): LogLine[] {
    return resultOf(body).flatMap(({ stream, values }) =>
      values
        .flatMap(([time, text, more]) => {
          const labels = { ...more?.structuredMetadata, ...stream };
          const from = this.origin(labels);
          const pod = this.labelled(labels, 'podLabel') ?? 'unknown';
          return from && POD_PATTERN.test(pod)
            ? [{ ...from, pod, time: millisecond(time), text }]
            : [];
        })
        // Loki gives the newest line first. The lines of a stack often share
        // their time, so only this order says which one came first.
        .reverse(),
    );
  }

  /**
   * Lines per container in each step that match one of `any`. Undefined when
   * the period holds no whole step, so that nothing was counted.
   */
  async counts(
    app: string,
    period: Period,
    stepSeconds: number,
    any: string[],
  ): Promise<CountSeries[] | undefined> {
    const step = stepSeconds * 1000;
    const first = (Math.floor(period.from / step) + 1) * step;
    const last = Math.floor(period.to / step) * step;
    if (any.length === 0) {
      return [];
    }
    if (last < first) {
      return undefined;
    }
    const { pieceLabel, containerLabel } = this.settings.app;
    const body = await this.read({
      query: `sum by (${pieceLabel}, ${containerLabel}) (count_over_time(${this.selector(
        app,
      )} ${anyOf(any)} [${stepSeconds}s]))`,
      start: nanoseconds(first),
      end: nanoseconds(last),
      step: String(stepSeconds),
    });
    if (body === TOO_LARGE) {
      throw new LokiRefusal(undefined);
    }
    const series: CountSeries[] = [];
    for (const { metric, values } of resultOf(body)) {
      const from = this.origin(metric);
      if (!from || series.length >= MAX_SERIES) {
        continue;
      }
      const seen = new Map(
        values.map(([time, count]) => [Number(time) * 1000, Number(count)]),
      );
      const points = [];
      for (let time = first; time <= last; time += step) {
        points.push({ time, count: seen.get(time) ?? 0 });
      }
      series.push({ resource: from.resource, points });
    }
    return series;
  }

  private selector(app: string): string {
    const matchers = Object.entries(this.settings.app.labels).map(
      ([name, value]) => `${name}=${quoted(withAppName(value, app))}`,
    );
    return `{${matchers.join(', ')}}`;
  }

  /** Labels can be forged by whoever writes to Loki, so an odd name drops the line. */
  private origin(
    labels: Record<string, unknown> | undefined,
  ): Pick<LogLine, 'resource' | 'container'> | undefined {
    const resource = this.labelled(labels, 'pieceLabel');
    const container = this.labelled(labels, 'containerLabel');
    return [resource, container].every(
      name => name === undefined || LABEL_VALUE.test(name),
    )
      ? { resource, container }
      : undefined;
  }

  /** The value of a label. The first time that one is not there, the log says which key names it. */
  private labelled(
    labels: Record<string, unknown> | undefined,
    key: keyof typeof LABEL_NAMES,
  ): string | undefined {
    const label = this.settings.app[key];
    const value = labels?.[label];
    if (value !== undefined && value !== '') {
      return String(value);
    }
    const isContainer = key === 'containerLabel';
    const isNeeded =
      !isContainer || this.settings.app.proxyContainers.length > 0;
    if (isNeeded && !this.missingLabels.has(key)) {
      this.missingLabels.add(key);
      this.logger.warn(
        `Loki returned lines without the label "${label}", so nothing says which ${
          LABEL_NAMES[key]
        } wrote them. If your apps have another label for it, set appLogs.app.${key}. If something that is no container wrote them, such as the events of Kubernetes, select only the lines of containers in appLogs.app.labels.${
          isContainer ? NOT_COUNTED : ''
        }`,
      );
    }
    return undefined;
  }

  private read(
    parameters: Record<string, string>,
  ): Promise<unknown | typeof TOO_LARGE> {
    const { baseUrl, headers, timeoutSeconds, maxResponseBytes } =
      this.settings.loki;
    return this.slots.run(async () => {
      try {
        const response = await this.fetch(
          `${baseUrl}/loki/api/v1/query_range`,
          {
            method: 'POST',
            headers: {
              ...headers,
              'Content-Type': 'application/x-www-form-urlencoded',
              // Otherwise Loki 3 splits what one container wrote by the level
              // that it reads in each line, and the order of a stack is lost.
              // What it holds next to a line then comes as a third value.
              'X-Loki-Response-Encoding-Flags': 'categorize-labels',
            },
            body: new URLSearchParams(parameters).toString(),
            signal: AbortSignal.timeout(timeoutSeconds * 1000),
          },
        );
        if (!response.ok) {
          await response.body?.cancel();
          throw new LokiRefusal(response.status);
        }
        const text = await textUpTo(response, maxResponseBytes);
        return text === undefined ? TOO_LARGE : JSON.parse(text);
      } catch (error) {
        throw error instanceof LokiRefusal
          ? error
          : new LokiRefusal(undefined, { cause: error });
      }
    });
  }
}

interface LokiResult {
  stream?: Record<string, unknown>;
  metric?: Record<string, unknown>;
  values: Array<[string | number, string, { structuredMetadata?: object }?]>;
}

/** A Loki that failed may say so in an answer with status 200. */
function resultOf(body: unknown): LokiResult[] {
  const { status, data } = (body ?? {}) as {
    status?: string;
    data?: { result?: LokiResult[] };
  };
  if (status !== 'success' || !Array.isArray(data?.result)) {
    throw new LokiRefusal(undefined);
  }
  return data.result.filter(entry => Array.isArray(entry?.values));
}

/** The body as text, or undefined when it is larger than `maxBytes`. */
export async function textUpTo(
  response: Response,
  maxBytes: number,
): Promise<string | undefined> {
  if (!response.body) {
    return '';
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      return Buffer.concat(chunks).toString('utf8');
    }
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return undefined;
    }
    chunks.push(value);
  }
}

/**
 * One filter per expression, joined by `or`. Loki searches for plain text
 * inside each one, which it cannot do for one long expression with `|`.
 */
function anyOf(patterns: string[]): string {
  return `|~ ${patterns.map(quoted).join(' or ')}`;
}

/** A LogQL string. Its escapes are the ones of JSON. */
function quoted(text: string): string {
  return JSON.stringify(text);
}

function escapedRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The nanoseconds of Loki are more digits than a number holds exactly. */
function millisecond(time: string | number): number {
  return Number(String(time).slice(0, -6));
}

function nanoseconds(time: number): string {
  return `${Math.floor(time)}000000`;
}
