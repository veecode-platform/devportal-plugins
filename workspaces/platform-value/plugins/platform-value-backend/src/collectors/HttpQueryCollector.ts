import { LoggerService } from '@backstage/backend-plugin-api';
import { MeasureReading } from '@veecode-platform/backstage-plugin-platform-value-common';
import { z } from 'zod/v3';
import { endOfDay } from '../domain/time';
import { requestSignal } from './request';
import { DailyQueryCollector, DailyReading, QueryMeasure } from './types';

const MAX_CONCURRENT_REQUESTS = 4;
const MAX_ERROR_BODY_CHARS = 200;

export interface HttpSourceConfig {
  baseUrl: string;
  headers?: Record<string, string>;
}

export interface HttpQueryCollectorOptions {
  sources: { prometheus?: HttpSourceConfig; loki?: HttpSourceConfig };
  /** IANA time zone that decides where each day ends. */
  timeZone: string;
  logger: LoggerService;
  fetchFn?: typeof fetch;
  now?: () => Date;
}

const queryResponseSchema = z.object({
  status: z.literal('success'),
  data: z.object({ resultType: z.string(), result: z.unknown() }),
});

const vectorSchema = z.array(
  z.object({ value: z.tuple([z.number(), z.string()]) }),
);
const scalarSchema = z.tuple([z.number(), z.string()]);

export class HttpQueryCollector implements DailyQueryCollector {
  private readonly options: HttpQueryCollectorOptions;
  private readonly fetchFn: typeof fetch;
  private readonly now: () => Date;

  constructor(options: HttpQueryCollectorOptions) {
    this.options = options;
    this.fetchFn = options.fetchFn ?? fetch;
    this.now = options.now ?? (() => new Date());
  }

  async readDays(
    measure: QueryMeasure,
    days: string[],
    signal: AbortSignal,
  ): Promise<DailyReading[]> {
    const { sources, timeZone, logger } = this.options;
    const source = sources[measure.source];
    if (!source) {
      return days.map(day => ({
        day,
        reading: noData('source not configured'),
      }));
    }

    const now = this.now().getTime();
    const readings = await mapWithConcurrency(
      days,
      MAX_CONCURRENT_REQUESTS,
      async (day): Promise<DailyReading> => {
        signal.throwIfAborted();
        const evaluatedAt = endOfDay(day, timeZone);
        if (evaluatedAt.getTime() > now) {
          return { day, reading: noData('day not finished') };
        }
        return {
          day,
          reading: await this.readAt(source, measure, evaluatedAt, signal),
        };
      },
    );

    const failures = readings.flatMap(({ reading }) =>
      reading.status === 'error' ? [reading.message] : [],
    );
    if (failures.length > 0) {
      logger.warn('Could not evaluate a query measure on some days', {
        measure: measure.id,
        failedDays: failures.length,
        error: failures[0],
      });
    }
    return readings;
  }

  private async readAt(
    source: HttpSourceConfig,
    measure: QueryMeasure,
    evaluatedAt: Date,
    signal: AbortSignal,
  ): Promise<MeasureReading> {
    try {
      const response = await this.fetchFn(
        queryUrl(measure.source, source.baseUrl, measure.query, evaluatedAt),
        { headers: source.headers, signal: requestSignal(signal) },
      );
      const body = await response.text();
      if (!response.ok) {
        return failure(
          `HTTP ${response.status}: ${body.slice(0, MAX_ERROR_BODY_CHARS)}`,
        );
      }
      return readingOf(parseJson(body));
    } catch (error) {
      return failure(errorMessage(error));
    }
  }
}

function queryUrl(
  sourceId: QueryMeasure['source'],
  baseUrl: string,
  query: string,
  evaluatedAt: Date,
): string {
  const encodedQuery = encodeURIComponent(query);
  if (sourceId === 'prometheus') {
    const seconds = Math.floor(evaluatedAt.getTime() / 1000);
    return `${baseUrl}/api/v1/query?query=${encodedQuery}&time=${seconds}`;
  }
  const rfc3339 = encodeURIComponent(evaluatedAt.toISOString());
  return `${baseUrl}/loki/api/v1/query?query=${encodedQuery}&time=${rfc3339}`;
}

function readingOf(body: unknown): MeasureReading {
  const { data } = parseOrThrow(queryResponseSchema, body, 'query response');
  switch (data.resultType) {
    case 'vector':
      return vectorReading(data.result);
    case 'scalar': {
      const [, raw] = parseOrThrow(scalarSchema, data.result, 'scalar result');
      return valueReading(raw);
    }
    default:
      return failure(
        `the query returned a ${data.resultType} result; use an instant query that returns a vector or a scalar`,
      );
  }
}

function vectorReading(result: unknown): MeasureReading {
  const series = parseOrThrow(vectorSchema, result, 'vector result');
  if (series.length === 0) {
    return noData('the query returned no series');
  }
  if (series.length > 1) {
    return failure(
      `the query returned ${series.length} series; aggregate it to one, for example with sum()`,
    );
  }
  const [, raw] = series[0].value;
  return valueReading(raw);
}

function valueReading(raw: string): MeasureReading {
  const value = Number.parseFloat(raw);
  return Number.isFinite(value)
    ? { status: 'ok', value }
    : noData(`the query returned ${raw}`);
}

function noData(reason: string): MeasureReading {
  return { status: 'no-data', reason };
}

function failure(message: string): MeasureReading {
  return { status: 'error', message };
}

function parseJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    throw new Error('the response is not JSON');
  }
}

function parseOrThrow<T>(
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  value: unknown,
  what: string,
): T {
  const parsed = schema.safeParse(value);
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
