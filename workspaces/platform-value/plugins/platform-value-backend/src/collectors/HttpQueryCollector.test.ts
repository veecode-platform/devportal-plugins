import { HttpQueryCollector, HttpSourceConfig } from './HttpQueryCollector';
import { REQUEST_TIMEOUT_MS } from './request';
import { QueryMeasure } from './types';

const NOW = new Date('2026-12-15T12:00:00Z');
const SIGNAL = new AbortController().signal;
const PROMETHEUS: HttpSourceConfig = {
  baseUrl: 'http://localhost:9090',
  headers: { 'X-Test-Header': 'header-value' },
};
const LOKI: HttpSourceConfig = { baseUrl: 'http://localhost:3100' };

const PROMETHEUS_MEASURE: QueryMeasure = {
  id: 'requests',
  source: 'prometheus',
  query: 'sum(increase(http_requests_total[1d]))',
};
const LOKI_MEASURE: QueryMeasure = {
  id: 'errors',
  source: 'loki',
  query: 'sum(count_over_time({app="x"} |= "error" [1d]))',
};

type Reply = { status?: number; body: string };

function success(resultType: string, result: unknown): Reply {
  return {
    body: JSON.stringify({ status: 'success', data: { resultType, result } }),
  };
}

function vector(...values: string[]): Reply {
  return success(
    'vector',
    values.map(value => ({ metric: {}, value: [1789000000, value] })),
  );
}

/** Unix seconds of the last whole second of a UTC day, as Prometheus receives it. */
function promTime(day: string): string {
  return String(Date.parse(`${day}T23:59:59Z`) / 1000);
}

function fakeFetch(
  route: (url: URL, headers: Headers) => Reply | Promise<Reply>,
) {
  const calls: Array<{ url: URL; headers: Headers }> = [];
  const fetchFn: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const headers = new Headers(init?.headers);
    calls.push({ url, headers });
    const reply = await route(url, headers);
    return new Response(reply.body, { status: reply.status ?? 200 });
  };
  return { fetchFn, calls };
}

function createCollector(options: {
  sources?: { prometheus?: HttpSourceConfig; loki?: HttpSourceConfig };
  timeZone?: string;
  fetchFn: typeof fetch;
}) {
  const logger = {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    child: jest.fn(),
  };
  const collector = new HttpQueryCollector({
    sources: options.sources ?? { prometheus: PROMETHEUS, loki: LOKI },
    timeZone: options.timeZone ?? 'UTC',
    logger,
    fetchFn: options.fetchFn,
    now: () => NOW,
  });
  return { collector, logger };
}

const delay = (ms: number) =>
  new Promise<void>(resolve => setTimeout(resolve, ms));

describe('HttpQueryCollector', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reports every day as not configured and sends no request when the source is missing', async () => {
    const { fetchFn, calls } = fakeFetch(() => vector('1'));
    const { collector } = createCollector({
      sources: { prometheus: PROMETHEUS },
      fetchFn,
    });

    const readings = await collector.readDays(
      LOKI_MEASURE,
      ['2026-12-13', '2026-12-14'],
      SIGNAL,
    );

    expect(readings).toEqual([
      {
        day: '2026-12-13',
        reading: { status: 'no-data', reason: 'source not configured' },
      },
      {
        day: '2026-12-14',
        reading: { status: 'no-data', reason: 'source not configured' },
      },
    ]);
    expect(calls).toHaveLength(0);
  });

  it('does not query a day until the day has ended', async () => {
    const { fetchFn, calls } = fakeFetch(() => vector('5'));
    const { collector } = createCollector({ fetchFn });

    const readings = await collector.readDays(
      PROMETHEUS_MEASURE,
      ['2026-12-14', '2026-12-15'],
      SIGNAL,
    );

    expect(readings).toEqual([
      { day: '2026-12-14', reading: { status: 'ok', value: 5 } },
      {
        day: '2026-12-15',
        reading: { status: 'no-data', reason: 'day not finished' },
      },
    ]);
    expect(calls).toHaveLength(1);
  });

  it('queries Prometheus at the end of the day with the query and the configured headers', async () => {
    const { fetchFn, calls } = fakeFetch(() => vector('42.5'));
    const { collector } = createCollector({ fetchFn });

    const readings = await collector.readDays(
      PROMETHEUS_MEASURE,
      ['2026-12-14'],
      SIGNAL,
    );

    expect(readings).toEqual([
      { day: '2026-12-14', reading: { status: 'ok', value: 42.5 } },
    ]);
    const [call] = calls;
    expect(call.url.origin + call.url.pathname).toBe(
      'http://localhost:9090/api/v1/query',
    );
    expect(call.url.searchParams.get('query')).toBe(PROMETHEUS_MEASURE.query);
    expect(call.url.searchParams.get('time')).toBe(promTime('2026-12-14'));
    expect(call.headers.get('X-Test-Header')).toBe('header-value');
  });

  it('evaluates Prometheus at the end of the local day in the configured time zone', async () => {
    const { fetchFn, calls } = fakeFetch(() => vector('1'));
    const { collector } = createCollector({
      timeZone: 'America/Sao_Paulo',
      fetchFn,
    });

    await collector.readDays(PROMETHEUS_MEASURE, ['2026-12-14'], SIGNAL);

    expect(calls[0].url.searchParams.get('time')).toBe(
      String(Date.parse('2026-12-15T02:59:59Z') / 1000),
    );
  });

  it('queries Loki at the end of the day with the time as an RFC 3339 instant', async () => {
    const { fetchFn, calls } = fakeFetch(() => vector('7'));
    const { collector } = createCollector({ fetchFn });

    const readings = await collector.readDays(
      LOKI_MEASURE,
      ['2026-12-14'],
      SIGNAL,
    );

    expect(readings).toEqual([
      { day: '2026-12-14', reading: { status: 'ok', value: 7 } },
    ]);
    const [call] = calls;
    expect(call.url.origin + call.url.pathname).toBe(
      'http://localhost:3100/loki/api/v1/query',
    );
    expect(call.url.searchParams.get('query')).toBe(LOKI_MEASURE.query);
    expect(call.url.searchParams.get('time')).toBe('2026-12-14T23:59:59.999Z');
  });

  it('reports no data when the query returns no series', async () => {
    const { fetchFn } = fakeFetch(() => vector());
    const { collector } = createCollector({ fetchFn });

    const readings = await collector.readDays(
      PROMETHEUS_MEASURE,
      ['2026-12-14'],
      SIGNAL,
    );

    expect(readings[0].reading).toEqual({
      status: 'no-data',
      reason: 'the query returned no series',
    });
  });

  it('reports an error that names the series count when the query returns several series', async () => {
    const { fetchFn } = fakeFetch(() => vector('1', '2'));
    const { collector } = createCollector({ fetchFn });

    const readings = await collector.readDays(
      PROMETHEUS_MEASURE,
      ['2026-12-14'],
      SIGNAL,
    );

    expect(readings[0].reading).toEqual({
      status: 'error',
      message:
        'the query returned 2 series; aggregate it to one, for example with sum()',
    });
  });

  it('reads a scalar result', async () => {
    const { fetchFn } = fakeFetch(() => success('scalar', [1789000000, '3']));
    const { collector } = createCollector({ fetchFn });

    const readings = await collector.readDays(
      PROMETHEUS_MEASURE,
      ['2026-12-14'],
      SIGNAL,
    );

    expect(readings[0].reading).toEqual({ status: 'ok', value: 3 });
  });

  it('reports an error that names the result type when it is neither a vector nor a scalar', async () => {
    const { fetchFn } = fakeFetch(() => success('matrix', []));
    const { collector } = createCollector({ fetchFn });

    const readings = await collector.readDays(
      PROMETHEUS_MEASURE,
      ['2026-12-14'],
      SIGNAL,
    );

    expect(readings[0].reading).toMatchObject({
      status: 'error',
      message: expect.stringContaining('matrix'),
    });
  });

  it('reports no data when the value is not a number', async () => {
    const { fetchFn } = fakeFetch(() => vector('NaN'));
    const { collector } = createCollector({ fetchFn });

    const readings = await collector.readDays(
      PROMETHEUS_MEASURE,
      ['2026-12-14'],
      SIGNAL,
    );

    expect(readings[0].reading).toEqual({
      status: 'no-data',
      reason: 'the query returned NaN',
    });
  });

  it('reports an HTTP error with the first 200 characters of the body', async () => {
    const { fetchFn } = fakeFetch(() => ({
      status: 422,
      body: 'e'.repeat(300),
    }));
    const { collector } = createCollector({ fetchFn });

    const readings = await collector.readDays(
      PROMETHEUS_MEASURE,
      ['2026-12-14'],
      SIGNAL,
    );

    expect(readings[0].reading).toEqual({
      status: 'error',
      message: `HTTP 422: ${'e'.repeat(200)}`,
    });
  });

  it('reports a network failure as an error and still reads the other days', async () => {
    const { fetchFn } = fakeFetch((url): Reply => {
      if (url.searchParams.get('time') === promTime('2026-12-13')) {
        throw new TypeError('fetch failed');
      }
      return vector('9');
    });
    const { collector } = createCollector({ fetchFn });

    const readings = await collector.readDays(
      PROMETHEUS_MEASURE,
      ['2026-12-13', '2026-12-14'],
      SIGNAL,
    );

    expect(readings).toEqual([
      {
        day: '2026-12-13',
        reading: { status: 'error', message: 'fetch failed' },
      },
      { day: '2026-12-14', reading: { status: 'ok', value: 9 } },
    ]);
  });

  it('logs one warning per measure with the number of failed days and the first message', async () => {
    const { fetchFn } = fakeFetch((url): Reply => {
      const time = url.searchParams.get('time');
      if (time === promTime('2026-12-12')) {
        throw new TypeError('connect ECONNREFUSED');
      }
      if (time === promTime('2026-12-13')) {
        throw new TypeError('fetch failed');
      }
      return vector('9');
    });
    const { collector, logger } = createCollector({ fetchFn });

    await collector.readDays(
      PROMETHEUS_MEASURE,
      ['2026-12-12', '2026-12-13', '2026-12-14'],
      SIGNAL,
    );

    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      'Could not evaluate a query measure on some days',
      { measure: 'requests', failedDays: 2, error: 'connect ECONNREFUSED' },
    );
  });

  it('reports an error when the response body is not JSON', async () => {
    const { fetchFn } = fakeFetch(() => ({ body: '<html>gateway</html>' }));
    const { collector } = createCollector({ fetchFn });

    const readings = await collector.readDays(
      PROMETHEUS_MEASURE,
      ['2026-12-14'],
      SIGNAL,
    );

    expect(readings[0].reading).toEqual({
      status: 'error',
      message: 'the response is not JSON',
    });
  });

  it('reports an error when a successful response does not have the query shape', async () => {
    const { fetchFn } = fakeFetch(() => ({
      body: JSON.stringify({ status: 'error', error: 'parse error' }),
    }));
    const { collector } = createCollector({ fetchFn });

    const readings = await collector.readDays(
      PROMETHEUS_MEASURE,
      ['2026-12-14'],
      SIGNAL,
    );

    expect(readings[0].reading).toMatchObject({
      status: 'error',
      message: expect.stringContaining(
        'query response has an unexpected shape',
      ),
    });
  });

  it('reads at most four days at once', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const { fetchFn } = fakeFetch(async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await delay(5);
      inFlight -= 1;
      return vector('1');
    });
    const { collector } = createCollector({ fetchFn });
    const days = Array.from(
      { length: 10 },
      (_, index) => `2026-12-${String(index + 1).padStart(2, '0')}`,
    );

    const readings = await collector.readDays(PROMETHEUS_MEASURE, days, SIGNAL);

    expect(readings).toHaveLength(10);
    expect(maxInFlight).toBe(4);
  });

  it('returns the readings in the order of the days when responses arrive out of order', async () => {
    const days = ['2026-12-10', '2026-12-11', '2026-12-12'];
    const { fetchFn } = fakeFetch(async url => {
      const index = days.findIndex(
        day => promTime(day) === url.searchParams.get('time'),
      );
      await delay(15 - index * 5);
      return vector(String(index + 1));
    });
    const { collector } = createCollector({ fetchFn });

    const readings = await collector.readDays(PROMETHEUS_MEASURE, days, SIGNAL);

    expect(readings).toEqual([
      { day: '2026-12-10', reading: { status: 'ok', value: 1 } },
      { day: '2026-12-11', reading: { status: 'ok', value: 2 } },
      { day: '2026-12-12', reading: { status: 'ok', value: 3 } },
    ]);
  });

  it('stops reading days once the collection is aborted, and rejects with the abort', async () => {
    const controller = new AbortController();
    let requests = 0;
    const fetchFn: typeof fetch = async (_input, init) => {
      requests += 1;
      controller.abort();
      init?.signal?.throwIfAborted();
      return new Response(vector('1').body);
    };
    const { collector } = createCollector({ fetchFn });
    const days = [
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
      '2026-12-14',
    ];

    await expect(
      collector.readDays(PROMETHEUS_MEASURE, days, controller.signal),
    ).rejects.toThrow(/aborted/);
    expect(requests).toBeLessThan(days.length);
  });

  it('bounds each request by the request timeout and reports a request that exceeds it as an error', async () => {
    const timeout = jest
      .spyOn(AbortSignal, 'timeout')
      .mockImplementation(() =>
        AbortSignal.abort(
          new DOMException('The operation timed out.', 'TimeoutError'),
        ),
      );
    const { collector } = createCollector({ fetchFn: hangingFetch() });

    const readings = await collector.readDays(
      PROMETHEUS_MEASURE,
      ['2026-12-14'],
      SIGNAL,
    );

    expect(timeout).toHaveBeenCalledWith(REQUEST_TIMEOUT_MS);
    expect(readings).toEqual([
      {
        day: '2026-12-14',
        reading: {
          status: 'error',
          message: expect.stringContaining('The operation timed out.'),
        },
      },
    ]);
  });
});

/** A fetch that never answers and rejects only when its signal aborts, as fetch does. */
function hangingFetch(): typeof fetch {
  return (_input, init) =>
    new Promise((_resolve, reject) => {
      const signal = init?.signal;
      if (signal?.aborted) {
        reject(signal.reason);
        return;
      }
      signal?.addEventListener('abort', () => reject(signal.reason));
    });
}
