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

/** Reads one day, 2026-12-14, and returns the readings with the requests sent. */
async function readOne(
  route: (url: URL, headers: Headers) => Reply | Promise<Reply>,
  options: { measure?: QueryMeasure; timeZone?: string } = {},
) {
  const { fetchFn, calls } = fakeFetch(route);
  const { collector } = createCollector({
    fetchFn,
    timeZone: options.timeZone,
  });
  const readings = await collector.readDays(
    options.measure ?? PROMETHEUS_MEASURE,
    ['2026-12-14'],
    SIGNAL,
  );
  return { readings, calls };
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
        reading: { status: 'no-data', reason: 'source-not-configured' },
      },
      {
        day: '2026-12-14',
        reading: { status: 'no-data', reason: 'source-not-configured' },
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
        reading: { status: 'no-data', reason: 'not-collected' },
      },
    ]);
    expect(calls).toHaveLength(1);
  });

  it('queries Prometheus at the end of the day with the query and the configured headers', async () => {
    const { readings, calls } = await readOne(() => vector('42.5'));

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
    const { calls } = await readOne(() => vector('1'), {
      timeZone: 'America/Sao_Paulo',
    });

    expect(calls[0].url.searchParams.get('time')).toBe(
      String(Date.parse('2026-12-15T02:59:59Z') / 1000),
    );
  });

  it('queries Loki at the end of the day with the time as an RFC 3339 instant', async () => {
    const { readings, calls } = await readOne(() => vector('7'), {
      measure: LOKI_MEASURE,
    });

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

  it.each([
    [
      'query returns no series',
      vector(),
      { status: 'no-data', reason: 'empty-result' },
    ],
    [
      'query returns several series',
      vector('1', '2'),
      {
        status: 'error',
        message:
          'the query returned 2 series; aggregate it to one, for example with sum()',
      },
    ],
    [
      'scalar result',
      success('scalar', [1789000000, '3']),
      { status: 'ok', value: 3 },
    ],
    [
      'matrix result type',
      success('matrix', []),
      { status: 'error', message: expect.stringContaining('matrix') },
    ],
    [
      'value is NaN',
      vector('NaN'),
      { status: 'no-data', reason: 'empty-result' },
    ],
    [
      'HTTP 422 body cut to 200 characters',
      { status: 422, body: 'e'.repeat(300) },
      { status: 'error', message: `HTTP 422: ${'e'.repeat(200)}` },
    ],
    [
      'body is not JSON',
      { body: '<html>gateway</html>' },
      { status: 'error', message: 'the response is not JSON' },
    ],
    [
      'successful reply of the wrong shape',
      { body: JSON.stringify({ status: 'error', error: 'parse error' }) },
      {
        status: 'error',
        message: expect.stringContaining(
          'query response has an unexpected shape',
        ),
      },
    ],
  ])('turns the reply into a reading: %s', async (_label, reply, reading) => {
    const { readings } = await readOne(() => reply);

    expect(readings[0].reading).toEqual(reading);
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

  it.each([
    [
      'a base URL with a user and a password',
      { baseUrl: 'http://reader:s3cret@localhost:1' },
      'platformValue.sources.prometheus.baseUrl must not carry a user or a password; send the credentials in platformValue.sources.prometheus.headers',
    ],
    [
      'a base URL with a user only',
      { baseUrl: 'http://s3cret@localhost:1' },
      'platformValue.sources.prometheus.baseUrl must not carry a user or a password; send the credentials in platformValue.sources.prometheus.headers',
    ],
    [
      'a header value with a line break',
      {
        baseUrl: 'http://localhost:1',
        headers: { 'X-Team': 'example', Authorization: 'Bearer s3\ncret' },
      },
      "platformValue.sources.prometheus.headers has a value for 'Authorization' that is not valid in an HTTP header",
    ],
    [
      'a header name with a space',
      {
        baseUrl: 'http://localhost:1',
        headers: { 'Authorization Bearer s3cret': '' },
      },
      'platformValue.sources.prometheus.headers has a name that is not valid in an HTTP header',
    ],
  ])(
    'names the setting to fix, without its value, for %s',
    async (_label, prometheus, message) => {
      // The real fetch, because it is the one that refuses these settings.
      const { collector, logger } = createCollector({
        sources: { prometheus },
        fetchFn: fetch,
      });

      const readings = await collector.readDays(
        PROMETHEUS_MEASURE,
        ['2026-12-14'],
        SIGNAL,
      );

      expect(readings).toEqual([
        { day: '2026-12-14', reading: { status: 'error', message } },
      ]);
      expect(logger.warn).toHaveBeenCalledWith(
        'Could not evaluate a query measure on some days',
        { measure: 'requests', failedDays: 1, error: message },
      );
    },
  );

  it.each([
    [
      'a network error',
      () => {
        throw new TypeError(
          'connect to http://reader:s3@cret@proxy.example.com:3128 failed',
        );
      },
      'connect to http://proxy.example.com:3128 failed',
    ],
    [
      'an HTTP error whose cut falls inside the address',
      () => ({
        status: 502,
        body: `${'e'.repeat(180)} http://reader:s3cret@proxy.example.com`,
      }),
      `HTTP 502: ${'e'.repeat(180)} http://proxy.exampl`,
    ],
  ])(
    'keeps the text of %s and takes the user and password out of its addresses',
    async (_label, route: () => Reply, message) => {
      const { readings } = await readOne(route);

      expect(readings[0].reading).toEqual({ status: 'error', message });
    },
  );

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
