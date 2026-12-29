import type { JsonObject } from '@backstage/types';
import { eventsOf, shortText } from './events';
import {
  accessLine,
  failedSave,
  fromLoki,
  lineAt,
  NODE_STACK,
  pinoLine,
  PROXY,
  settingsWith,
} from './fixtures';
import type { LogLine } from './loki';
import {
  problemPatterns,
  REFUSED_VISITOR,
  shortStack,
  sortEvents,
} from './problems';
import { createRedactor } from './redact';
import { summarize } from './requests';

const settings = settingsWith();
const sorted = async (lines: LogLine[], rules = settings) =>
  sortEvents(
    await eventsOf(lines, createRedactor(rules), rules.app.proxyContainers),
    rules,
  );

describe('what counts as a problem', () => {
  it('counts one failed save once, with its cause and its route', async () => {
    const { problems } = await sorted(failedSave(0, 'a1'));

    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({
      kind: 'app_error',
      resource: 'shop-back',
      count: 1,
      status: 500,
      route: 'POST /api/orders',
    });
    expect(problems[0].text).toContain('/srv/shop/orders.js:42:18');
    expect(problems[0].text).toContain('... 2 library frames');
    expect(problems[0].text).not.toContain('failed with status code');
  });

  it('joins the lines of one failure when the app writes no trace id', async () => {
    const lines = failedSave(0, 'a1').map(line => ({
      ...line,
      text: line.text.replace(',"trace_id":"a1"', ''),
    }));

    expect((await sorted(lines)).problems).toHaveLength(1);
  });

  it('counts the same failure again and again as one kind', async () => {
    const { problems } = await sorted([
      ...failedSave(0, 'a1'),
      ...failedSave(60, 'a2'),
      ...failedSave(120, 'a3'),
    ]);

    expect(problems).toHaveLength(1);
    expect(problems[0].count).toBe(3);
    expect(problems[0].last - problems[0].first).toBe(120_000);
  });

  it('finds no problem in a healthy app whose logs look like trouble', async () => {
    const { problems, noise, visitors } = await sorted([
      lineAt(0, accessLine({ path: '/api/tasks/1', status: 502 }), PROXY),
      lineAt(
        0,
        '[2026/03/04 17:00:00] [error_page.go:91] Error proxying to upstream server: context canceled',
        PROXY,
      ),
      lineAt(10, accessLine({ path: '/api/', status: 401, user: '-' }), PROXY),
      lineAt(
        10,
        '[2026/03/04 17:00:10] [oauthproxy.go:1095] No valid authentication in request. Access Denied.',
        PROXY,
      ),
      lineAt(
        20,
        '[otel.javaagent 2026-03-04 17:00:20:123 +0000] [OkHttp http://collector:4318/...] ERROR io.opentelemetry.exporter.internal.http.HttpExporter - Failed to export spans.',
      ),
      lineAt(20, 'java.net.ConnectException: Failed to connect to collector'),
      lineAt(
        20,
        '\tat okhttp3.internal.connection.RealCall.execute(RealCall.kt:1)',
      ),
      lineAt(20, 'Caused by: java.net.ConnectException: Connection refused'),
      lineAt(20, '\t... 24 more'),
    ]);

    expect(problems).toEqual([]);
    expect(noise).toBe(4);
    expect(visitors).toBe(1);
  });

  it('tells a proxy that could not reach the app from an error of the app', async () => {
    const { problems } = await sorted([
      lineAt(0, accessLine({ path: '/api/tasks', status: 502 }), PROXY),
      lineAt(
        0,
        '[2026/03/04 17:00:00] [error_page.go:91] Error proxying to upstream server: dial tcp 10.0.0.1:3000: connect: connection refused',
        PROXY,
      ),
    ]);

    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ count: 1, status: 502 });
    expect(problems[0].kind).toBe('unreachable');
  });

  it('names a failed start, whatever else the lines around it say', async () => {
    const { problems } = await sorted([
      lineAt(0, 'SCHEMA_UPGRADE_FAILED: 0002_age: value in an invalid format'),
      lineAt(
        5,
        pinoLine(50, 'cannot open the shop', {
          err: { type: 'Error', message: 'no port' },
        }),
      ),
    ]);

    expect(problems.map(problem => problem.kind)).toEqual([
      'did_not_start',
      'did_not_start',
    ]);
  });

  it('calls no error what the app refused, a person who may not do it included', async () => {
    const { problems } = await sorted([
      lineAt(
        0,
        accessLine({ method: 'POST', path: '/api/orders', status: 400 }),
        PROXY,
      ),
      lineAt(1, accessLine({ path: '/api/admin', status: 403 }), PROXY),
    ]);

    expect(problems).toMatchObject([
      { kind: 'refused_request', status: 403 },
      { kind: 'refused_request', status: 400 },
    ]);
  });

  it('lets no visitor without sign-in fill the list of problems', async () => {
    const { problems, visitors } = await sorted(
      Array.from({ length: 50 }, (_, index) =>
        lineAt(
          index,
          accessLine({ path: `/wp-admin/${index}`, status: 404, user: '-' }),
          PROXY,
        ),
      ),
    );

    expect(problems).toEqual([]);
    expect(visitors).toBe(50);
  });

  it('reads an error with its stack from the ECS format', async () => {
    const stack = [
      'java.lang.IllegalStateException: no month',
      ...Array.from(
        { length: 30 },
        (_, i) => `\tat org.framework.A${i}.b(A.java:1)`,
      ),
      '\tat com.example.shop.Months.close(Months.java:88)',
      ...Array.from(
        { length: 30 },
        (_, i) => `\tat org.server.C${i}.d(C.java:1)`,
      ),
      'Caused by: java.lang.NullPointerException: value',
      '\tat com.example.shop.Values.read(Values.java:12)',
      '\t... 61 more',
    ].join('\n');
    const { problems } = await sorted([
      lineAt(
        0,
        JSON.stringify({
          '@timestamp': 'x',
          log: { level: 'ERROR', logger: 'com.example.shop.Api' },
          message: 'request failed',
          error: {
            type: 'java.lang.IllegalStateException',
            stack_trace: stack,
          },
        }),
      ),
    ]);

    expect(problems[0].kind).toBe('app_error');
    expect(problems[0].text).toContain('Months.java:88');
    expect(problems[0].text).toContain(
      'Caused by: java.lang.NullPointerException',
    );
    expect(problems[0].text).toContain('Values.java:12');
    expect(problems[0].text.length).toBeLessThan(600);
  });

  it('takes a stack for an error when the line has no level, and shows its type once', async () => {
    const { problems } = await sorted([
      lineAt(
        0,
        JSON.stringify({
          message: 'cannot save',
          err: { type: 'TypeError', status: 500, stack: NODE_STACK },
        }),
      ),
    ]);

    expect(problems).toMatchObject([{ kind: 'app_error' }]);
    expect(problems[0].text).not.toMatch(/"type"|"status"/);
  });

  it.each([
    ['logfmt', 'time=2026-03-04T17:00:00Z level=error msg="cannot save"'],
    ['a level in quotes', 'level="fatal" msg="cannot save"'],
    ['levelname', '{"levelname":"ERROR","message":"cannot save"}'],
  ])('reads an error in %s', async (_case, line) => {
    const { problems } = await sorted([lineAt(0, line)]);

    expect(problems).toMatchObject([{ kind: 'app_error', count: 1 }]);
  });

  it('takes for an error what the configuration names, and not what a visitor writes', async () => {
    const line = 'E0304 17:00:00.000000 1 server.go:9] cannot save';
    const lines = [
      lineAt(0, line),
      lineAt(60, line, PROXY),
      lineAt(120, accessLine({ path: '/E0304', status: 200 }), PROXY),
    ];

    const byDefault = await sorted(lines);
    const configured = await sorted(
      lines,
      settingsWith({ failures: ['E[0-9]{4} '] }),
    );

    expect(byDefault.problems).toEqual([]);
    expect(configured.problems).toMatchObject([
      { kind: 'app_error', count: 1, resource: 'shop-back' },
    ]);
  });

  const SPRING = (level: string, logger: string, said: string, thread = 1) =>
    `2026-03-04T17:00:00.000Z ${level.padStart(
      5,
    )} 1 --- [shop] [nio-8080-exec-${thread}] ${logger.padEnd(40)} : ${said}`;
  const RESOLVED = '.w.s.m.s.DefaultHandlerExceptionResolver';
  const servlet = (seconds: number, error: string, frame: string, thread = 1) =>
    [
      SPRING(
        'ERROR',
        'o.a.c.c.C.[.[.[/].[dispatcherServlet]',
        `Servlet.service() for servlet [dispatcherServlet] in context with path [] threw exception [Request processing failed: ${error}] with root cause`,
        thread,
      ),
      '',
      error,
      `\tat ${frame}`,
      '\tat org.springframework.web.Foo.bar(Foo.java:1)',
    ].map(text => lineAt(seconds, text));

  it.each([
    [
      'a warning of Spring about a body that it refused',
      SPRING(
        'WARN',
        RESOLVED,
        "Resolved [org.springframework.http.converter.HttpMessageNotReadableException: JSON parse error: Unexpected character ('}' (code 125))]",
      ),
    ],
    [
      'a warning of Spring about a page that does not exist',
      SPRING(
        'WARN',
        RESOLVED,
        'Resolved [org.springframework.web.servlet.resource.NoResourceFoundException: No static resource favicon.ico.]',
      ),
    ],
    [
      'a new attempt after an error',
      SPRING(
        'INFO',
        'c.e.shop.Retry',
        'Retrying after java.net.SocketTimeoutException: Read timed out (attempt 1 of 3)',
      ),
    ],
    ['a count of errors', 'Import finished: 120 rows, 0 ERROR, 2 WARN'],
    [
      'what a person looked for',
      '2026-03-04 17:00:00 INFO  SearchController - search term: ERROR',
    ],
  ])('believes the level that the writer gave: %s', async (_case, line) => {
    const { problems } = await sorted([
      lineAt(0, line),
      lineAt(
        0.003,
        accessLine({ method: 'POST', path: '/api/orders', status: 400 }),
        PROXY,
      ),
    ]);

    expect(problems).toMatchObject([{ kind: 'refused_request', count: 1 }]);
  });

  it('shows both of two errors whose lines start alike', async () => {
    const first = 'java.lang.NullPointerException: "price" is null';
    const second = 'java.lang.NullPointerException: "client" is null';
    const { problems } = await sorted([
      ...servlet(0, first, 'com.example.shop.Orders.save(Orders.java:31)'),
      ...servlet(60, second, 'com.example.shop.Clients.list(Clients.java:77)'),
      ...servlet(90, first, 'com.example.shop.Orders.save(Orders.java:31)', 7),
    ]);

    expect(problems).toMatchObject([
      { count: 2, text: expect.stringContaining('Orders.java:31') },
      { count: 1, text: expect.stringContaining('Clients.java:77') },
    ]);
  });

  it('shows both places of the code that fail with the same long message', async () => {
    const error =
      'java.lang.NullPointerException: Cannot invoke "com.example.shop.prices.PriceList.totalOfEveryLine()" because the return value of "com.example.shop.orders.Order.priceList()" is null';
    const { problems } = await sorted([
      ...servlet(0, error, 'com.example.shop.Orders.save(Orders.java:31)'),
      ...servlet(60, error, 'com.example.shop.Clients.list(Clients.java:77)'),
    ]);

    expect(problems).toHaveLength(2);
  });

  it('reads the traceback that Python puts in a field', async () => {
    const { problems } = await sorted([
      lineAt(
        0,
        JSON.stringify({
          levelname: 'ERROR',
          message: 'could not save the order',
          exc_info:
            'Traceback (most recent call last):\n  File "/srv/shop/orders.py", line 31, in save\nKeyError: \'total\'',
        }),
      ),
    ]);

    expect(problems).toMatchObject([
      { text: expect.stringContaining("\nKeyError: 'total'") },
    ]);
    expect(problems[0].text).not.toContain('exc_info');
  });

  it('shows both of two messages that differ only at their end', async () => {
    const said =
      'The nightly import of the orders of the shop did not end because of a problem with';
    const { problems } = await sorted([
      lineAt(0, SPRING('ERROR', 'c.e.s.OrderImport', `${said} the price list`)),
      lineAt(60, SPRING('ERROR', 'c.e.s.OrderImport', `${said} the stock`)),
    ]);

    expect(problems).toHaveLength(2);
  });

  it('counts as one kind the errors that differ by an identifier', async () => {
    const ids = [
      '6f07549f-d43b-4db5-9a9f-c4b1adf7dac7',
      'de85becb-33a2-4bf3-9490-9d8f1e508bd9',
      'aaf3c91b0d2e',
      'bbf3c91b0d2e',
    ];
    const { problems } = await sorted(
      ids.map((id, index) =>
        lineAt(
          index * 60,
          pinoLine(50, 'cannot send', {
            err: { type: 'Error', message: `order ${id} has no address` },
          }),
        ),
      ),
    );

    expect(problems).toMatchObject([{ count: 4 }]);
  });

  it('keeps the reason of an error of Node', async () => {
    // Real output of Node 24.
    const lines = [
      'Error: cannot load prices',
      '    at load (/srv/shop/prices.js:2:121)',
      '    at process.processTicksAndRejections (node:internal/process/task_queues:104:5) {',
      '  [cause]: Error: connect ECONNREFUSED 127.0.0.1:1',
      '      at TCPConnectWrap.afterConnect [as oncomplete] (node:net:2083:16) {',
      '    errno: -111,',
      "    code: 'ECONNREFUSED',",
      "    syscall: 'connect',",
      "    address: '127.0.0.1',",
      '    port: 1',
      '  }',
      '}',
    ];
    const several = [
      'AggregateError [ECONNREFUSED]: ',
      '    at internalConnectMultiple (node:net:1139:18)',
      '    at afterConnectMultiple (node:net:1714:7) {',
      "  code: 'ECONNREFUSED',",
      '  [errors]: [',
      '    Error: connect ECONNREFUSED ::1:5432',
      '        at createConnectionError (node:net:1677:14)',
      '    },',
      '  ]',
      '}',
    ];
    const { problems } = await sorted([
      ...lines.map(text => lineAt(0, text)),
      ...several.map(text => lineAt(60, text)),
    ]);

    expect(problems).toHaveLength(2);
    expect(problems[0].text).toContain('Error: connect ECONNREFUSED ::1:5432');
    expect(problems[1].text).toContain(
      '[cause]: Error: connect ECONNREFUSED 127.0.0.1:1',
    );
    expect(problems[1].text).toContain("code: 'ECONNREFUSED'");
  });

  it('reads what Spring says about a start that failed as one problem', async () => {
    const { problems } = await sorted(
      [
        SPRING('ERROR', 'o.s.b.d.LoggingFailureAnalysisReporter', ''),
        '',
        '***************************',
        'APPLICATION FAILED TO START',
        '***************************',
        '',
        'Description:',
        '',
        'Failed to configure a DataSource: no url is set.',
        '',
        'Action:',
        '',
        'Consider the following:',
        '\tIf you want an embedded database, put it on the classpath.',
        '',
      ].map((text, index) => lineAt(index / 1e5, text)),
      settingsWith({ startFailures: ['APPLICATION FAILED TO START'] }),
    );

    expect(problems).toMatchObject([
      {
        kind: 'did_not_start',
        count: 1,
        text: expect.stringContaining('Failed to configure a DataSource'),
      },
    ]);
  });

  it('counts once an error that Python writes above its traceback', async () => {
    const { problems } = await sorted(
      [
        '2026-03-04 17:00:00,123 ERROR shop.orders could not save the order',
        'Traceback (most recent call last):',
        '  File "/srv/shop/orders.py", line 31, in save',
        '    total = price["total"]',
        "KeyError: 'total'",
      ].map(text => lineAt(0, text)),
    );

    expect(problems).toMatchObject([
      { count: 1, text: expect.stringContaining("KeyError: 'total'") },
    ]);
  });

  it('takes no information line for a problem because of a word in it', async () => {
    const { problems } = await sorted([
      lineAt(0, pinoLine(30, 'error report sent: 0 failures')),
    ]);

    expect(problems).toEqual([]);
  });

  it('shows an object that is not JSON as it was written', async () => {
    const { activity } = await sorted([lineAt(0, "{ user: 'app', size: 3 }")]);

    expect(shortText(activity[0])).toBe("{ user: 'app', size: 3 }");
  });

  it('joins no line of later, and none to a line of JSON', async () => {
    const { problems } = await sorted([
      lineAt(0, 'ERROR cannot save'),
      lineAt(30, '  3 orders were read'),
      lineAt(60, pinoLine(50, 'cannot read')),
      lineAt(60.001, '\t3 clients were read'),
    ]);

    expect(problems.map(({ text }) => text)).toEqual([
      'cannot read',
      'ERROR cannot save',
    ]);
  });

  it('joins a plain stack of many lines into one problem', async () => {
    const { problems } = await sorted([
      lineAt(0, 'Error: order not found'),
      ...Array.from({ length: 35 }, (_, i) =>
        lineAt(0, `    at step${i} (/srv/shop/a.js:${i}:1)`),
      ),
    ]);

    expect(problems).toHaveLength(1);
    expect(problems[0].count).toBe(1);
  });

  it('gives two failures at the same moment to their own routes', async () => {
    const failure = (seconds: number, name: string) => [
      lineAt(
        seconds,
        pinoLine(50, 'could not finish the request', {
          err: { type: 'TypeError', message: name },
        }),
      ),
      lineAt(
        seconds + 0.001,
        pinoLine(30, 'request errored', {
          req: { method: 'GET', url: `/api/${name}` },
          res: { statusCode: 500 },
        }),
      ),
    ];
    const { problems } = await sorted([
      ...failure(0, 'orders'),
      ...failure(0.1, 'clients'),
      ...failure(0.2, 'totals'),
    ]);

    expect(problems).toHaveLength(3);
    for (const { route, text } of problems) {
      expect(text).toContain(route?.split('/').pop());
    }
  });

  const thrown = (seconds: number, name: string, rest = {}) =>
    lineAt(
      seconds,
      pinoLine(50, `cannot read ${name}`, {
        err: { type: 'TypeError', message: name },
        ...rest,
      }),
    );
  const failed = (seconds: number, name: string, rest = {}) =>
    lineAt(
      seconds,
      pinoLine(30, 'request errored', {
        req: { method: 'GET', url: `/api/${name}` },
        res: { statusCode: 500 },
        ...rest,
      }),
    );

  it('gives no route to errors that could belong to each other', async () => {
    const { problems } = await sorted([
      thrown(0, 'orders'),
      thrown(0.001, 'clients'),
      failed(0.002, 'clients'),
      failed(0.003, 'orders'),
    ]);

    const errors = problems.filter(({ text }) => text.includes('cannot read'));
    expect(errors).toHaveLength(2);
    expect(errors.map(({ route }) => route)).toStrictEqual([
      undefined,
      undefined,
    ]);
  });

  it('ties errors that happen together to their routes by the trace id', async () => {
    const { problems } = await sorted([
      thrown(0, 'orders', { trace_id: 'a' }),
      thrown(0.001, 'clients', { trace_id: 'b' }),
      failed(0.002, 'clients', { trace_id: 'b' }),
      failed(0.003, 'orders', { trace_id: 'a' }),
    ]);

    expect(problems).toHaveLength(2);
    for (const { route, text } of problems) {
      expect(text).toContain(`cannot read ${route?.split('/').pop()}`);
    }
  });

  it('shows every error of one request, each with its route', async () => {
    const { problems } = await sorted([
      thrown(0, 'the cache', { trace_id: 'a' }),
      thrown(0.04, 'stock', { trace_id: 'a' }),
      thrown(0.041, 'stock', { trace_id: 'a' }),
      failed(0.05, 'stock', { trace_id: 'a' }),
      lineAt(0.06, accessLine({ path: '/api/stock', status: 500 }), PROXY),
    ]);

    expect(problems.map(({ route, count }) => [route, count])).toEqual([
      ['GET /api/stock', 1],
      ['GET /api/stock', 1],
    ]);
    const texts = problems.map(({ text }) => text).join('\n');
    expect(texts).toContain('cannot read the cache');
    expect(texts).toContain('cannot read stock');
  });

  it('ties two failed calls of one trace by their time, or to no route', async () => {
    const [orders, stock] = ['orders', 'stock'].map(name => ({
      error: (seconds: number) => thrown(seconds, name, { trace_id: 'a' }),
      call: (seconds: number) => failed(seconds, name, { trace_id: 'a' }),
    }));

    const apart = await sorted([
      orders.error(0),
      orders.call(0.001),
      stock.error(0.04),
      stock.call(0.041),
    ]);
    const together = await sorted([
      orders.error(0),
      stock.error(0.001),
      stock.call(0.002),
      orders.call(0.003),
    ]);

    expect(apart.problems).toHaveLength(2);
    for (const { route, text } of apart.problems) {
      expect(text).toContain(`cannot read ${route?.split('/').pop()}`);
    }
    expect(
      together.problems
        .filter(({ text }) => text.includes('cannot read'))
        .map(({ route }) => route),
    ).toStrictEqual([undefined, undefined]);
  });

  it('ties an error to the request that it belongs to, also when that one was answered', async () => {
    const { problems } = await sorted([
      thrown(0, 'the logo', { trace_id: 'a' }),
      lineAt(
        0.001,
        pinoLine(30, 'request completed', {
          req: { method: 'GET', url: '/api/logo' },
          res: { statusCode: 200 },
          trace_id: 'a',
        }),
      ),
      thrown(0.4, 'stock', { trace_id: 'a' }),
      failed(0.401, 'stock', { trace_id: 'a' }),
    ]);

    expect(problems).toMatchObject([
      { route: 'GET /api/stock', text: expect.stringContaining('read stock') },
      { route: 'GET /api/logo', status: 200 },
    ]);
  });

  it('counts once an error that two layers of the code write', async () => {
    const err = {
      type: 'TypeError',
      message: 'no price',
      stack: 'TypeError: no price\n    at total (/srv/shop/prices.js:4:9)',
    };
    const { problems } = await sorted([
      lineAt(0, pinoLine(50, 'cannot add up', { err, trace_id: 'a' })),
      lineAt(0.001, pinoLine(50, 'cannot save', { err, trace_id: 'a' })),
      failed(0.002, 'orders', { trace_id: 'a' }),
    ]);

    expect(problems).toMatchObject([{ count: 1, route: 'GET /api/orders' }]);
  });

  it('prefers the request of the same piece, and then the next one of the trace', async () => {
    const page = (seconds: number) =>
      lineAt(
        seconds,
        pinoLine(30, 'request completed', {
          req: { method: 'GET', url: '/page' },
          res: { statusCode: 200 },
          trace_id: 'a',
        }),
        { resource: 'shop-front', pod: 'shop-front-1' },
      );

    const { problems } = await sorted([
      thrown(0, 'stock', { trace_id: 'a' }),
      page(0.001),
      failed(1, 'stock', { trace_id: 'a' }),
      failed(5, 'orders', { trace_id: 'a' }),
    ]);

    expect(problems).toMatchObject([
      { route: 'GET /api/orders' },
      {
        route: 'GET /api/stock',
        text: expect.stringContaining('cannot read stock'),
      },
    ]);
  });

  describe('when a browser gives one trace id to many requests', () => {
    const trace = { trace_id: 'a' };
    const ended = (seconds: number, name: string, statusCode: number) =>
      lineAt(
        seconds,
        pinoLine(30, 'request completed', {
          req: { method: 'GET', url: `/api/${name}` },
          res: { statusCode },
          ...trace,
        }),
      );
    const inFront = (line: LogLine) => ({
      ...line,
      resource: 'shop-front',
      pod: 'shop-front-1',
    });
    const told = ({ problems }: Awaited<ReturnType<typeof sorted>>) =>
      problems.map(({ kind, route, status }) => [kind, route, status]);

    it.each([
      ['much later', 600, 500],
      ['a moment later, in another way', 1, 400],
    ])(
      'counts apart two requests of two pieces that fail %s',
      async (_case, seconds, status) => {
        const result = await sorted([
          ended(0, 'orders', status),
          inFront(ended(seconds, 'payments', 500)),
        ]);

        expect(told(result)).toHaveLength(2);
        expect(told(result)).toContainEqual([
          'app_error',
          'GET /api/payments',
          500,
        ]);
        expect(told(result)).toContainEqual([
          status === 500 ? 'app_error' : 'refused_request',
          'GET /api/orders',
          status,
        ]);
      },
    );

    it('joins the request of one piece to none of two that failed in another', async () => {
      const result = await sorted([
        ended(0, 'orders', 400),
        ended(1, 'stock', 500),
        inFront(ended(2, 'payments', 500)),
      ]);

      expect(told(result)).toHaveLength(3);
    });

    it.each([
      ['one that ended long before it', [ended(-300, 'home', 200)]],
      [
        'two that ended long before it',
        [ended(-301, 'home', 500), ended(-300, 'menu', 500)],
      ],
      [
        'two that failed soon after it',
        [ended(1, 'home', 500), ended(2, 'menu', 500)],
      ],
      [
        'one that was answered soon after it, and another',
        [ended(-300, 'home', 200), ended(0.5, 'news', 200)],
      ],
    ])(
      'gives no route to an error whose trace holds only %s',
      async (_case, requests) => {
        const { problems } = await sorted(
          [...requests, thrown(0, 'stock', trace)].sort(
            (a, b) => a.time - b.time,
          ),
        );

        const error = problems.find(({ text }) => text.includes('cannot read'));
        expect(error).toMatchObject({ kind: 'app_error', count: 1 });
        expect(error).not.toHaveProperty('route');
        expect(error).not.toHaveProperty('status');
      },
    );

    it.each([
      ['ends much later', 20, 201],
      ['ended a moment before', -1, 504],
    ])(
      'still ties an error to the only request of its trace, which %s',
      async (_case, seconds, status) => {
        const { problems } = await sorted(
          [thrown(0, 'stock', trace), ended(seconds, 'orders', status)].sort(
            (a, b) => a.time - b.time,
          ),
        );

        expect(problems).toMatchObject([
          { kind: 'app_error', count: 1, route: 'GET /api/orders', status },
        ]);
      },
    );
  });

  it('gives an error of a trace in doubt to no request of another trace', async () => {
    const answered = (seconds: number, name: string) =>
      lineAt(
        seconds,
        pinoLine(30, 'request completed', {
          req: { method: 'GET', url: `/api/${name}` },
          res: { statusCode: 200 },
          trace_id: 'a',
        }),
      );

    const { problems } = await sorted([
      thrown(0, 'the logo', { trace_id: 'a' }),
      answered(0.001, 'logo'),
      answered(0.002, 'menu'),
      failed(0.003, 'stock', { trace_id: 'b' }),
    ]);

    expect(problems.map(({ route }) => route).sort()).toStrictEqual([
      'GET /api/stock',
      undefined,
    ]);
  });

  it('counts each failure of a job that writes one trace id', async () => {
    const { problems } = await sorted([
      thrown(0, 'step a', { trace_id: 'a' }),
      thrown(300, 'step b', { trace_id: 'a' }),
      thrown(600, 'step b', { trace_id: 'a' }),
    ]);

    expect(
      problems.map(({ count, last, first }) => [count, last - first]),
    ).toEqual([
      [2, 300_000],
      [1, 0],
    ]);
  });

  it('gives no route to an error that is logged early in a slow request', async () => {
    const { problems } = await sorted([
      thrown(0, 'orders'),
      failed(2.5, 'orders', { responseTime: 2_500 }),
    ]);

    expect(problems.map(({ route }) => route)).toStrictEqual([
      'GET /api/orders',
      undefined,
    ]);
  });

  it('ties an error that names its request to no other one', async () => {
    const photo = { req: { method: 'GET', url: '/api/photo' } };

    const other = await sorted([
      thrown(0, 'the photo', photo),
      failed(0.01, 'orders'),
    ]);
    const own = await sorted([
      thrown(0, 'the photo', photo),
      failed(0.01, 'photo'),
    ]);
    const traced = await sorted([
      thrown(0, 'the photo', { trace_id: 'a' }),
      failed(0.01, 'orders', { trace_id: 'b' }),
    ]);

    for (const [{ problems }, route] of [
      [other, 'GET /api/photo'],
      [traced, undefined],
    ] as const) {
      expect(
        problems.map(one => [one.route, one.status, one.count]),
      ).toStrictEqual([
        ['GET /api/orders', 500, 1],
        [route, undefined, 1],
      ]);
    }
    expect(own.problems).toMatchObject([{ count: 1, route: 'GET /api/photo' }]);
  });

  it.each([
    ['by time', {}],
    ['by the trace id of a page', { trace_id: 'a' }],
  ])(
    'ties an error to no request with the same path and another method: %s',
    async (_case, trace) => {
      const call = (seconds: number, method: string, statusCode: number) =>
        lineAt(
          seconds,
          pinoLine(30, 'request completed', {
            req: { method, url: '/api/orders' },
            res: { statusCode },
            ...trace,
          }),
        );
      const { problems } = await sorted([
        call(0, 'POST', 500),
        thrown(0.02, 'the discounts', {
          req: { method: 'GET', url: '/api/orders' },
          ...trace,
        }),
        call(0.055, 'GET', 200),
      ]);

      expect(problems).toHaveLength(2);
      const [error, save] = ['the discounts', 'request completed'].map(said =>
        problems.find(({ text }) => text.includes(said)),
      );
      expect(error).toMatchObject({ kind: 'app_error', count: 1 });
      expect(error?.route).toBe('GET /api/orders');
      expect(error?.status).not.toBe(500);
      expect(save).toMatchObject({ route: 'POST /api/orders', status: 500 });
    },
  );

  it('says the route that the line of an error names, and no status, when no request is tied to it', async () => {
    const req = { method: 'GET', url: '/api/report?month=1' };
    const { problems } = await sorted([
      thrown(0, 'the report', { req }),
      failed(2, 'report'),
    ]);

    expect(problems).toMatchObject([
      { status: 500, route: 'GET /api/report' },
      { route: 'GET /api/report', text: expect.stringContaining('the report') },
    ]);
    expect(problems[1].status).toBeUndefined();
  });

  it('takes no address of another service for a route of the app', async () => {
    const req = { method: 'GET', url: 'https://bank.example.com/rates' };
    const { problems } = await sorted([thrown(0, 'the rates', { req })]);

    expect(problems).toMatchObject([{ kind: 'app_error', count: 1 }]);
    expect(problems[0].route).toBeUndefined();
  });

  it('counts apart two equal errors of one trace that name two requests', async () => {
    const save = (seconds: number, url: string) =>
      lineAt(
        seconds,
        pinoLine(50, 'could not save', {
          req: { method: 'POST', url },
          trace_id: 'a',
        }),
      );
    const { problems } = await sorted([
      save(0, '/api/orders'),
      save(0.1, '/api/clients'),
    ]);

    expect(problems.map(({ route, count }) => [route, count]).sort()).toEqual([
      ['POST /api/clients', 1],
      ['POST /api/orders', 1],
    ]);
  });

  it('ties no second error to a request that has its own, of only a message', async () => {
    const { problems } = await sorted([
      lineAt(0, pinoLine(50, 'the bank refused', { trace_id: 'a' })),
      failed(0.004, 'orders', { trace_id: 'a' }),
      thrown(0.1, 'the report'),
    ]);

    expect(problems).toMatchObject([
      { text: expect.stringContaining('cannot read the report') },
      { route: 'GET /api/orders', text: 'the bank refused' },
    ]);
    expect(problems[0].route).toBeUndefined();
  });

  it('counts apart two requests with other paths that fail together', async () => {
    const { problems } = await sorted([
      failed(0, 'orders'),
      lineAt(0.001, accessLine({ path: '/api/clients', status: 500 }), PROXY),
    ]);

    expect(problems).toHaveLength(2);
  });

  it('counts once a request whose path the proxy shortens', async () => {
    const { problems } = await sorted([
      thrown(0, 'orders'),
      lineAt(
        0.001,
        pinoLine(30, 'request errored', {
          req: { method: 'GET', url: '/orders' },
          res: { statusCode: 500 },
        }),
      ),
      lineAt(0.003, accessLine({ path: '/api/orders', status: 500 }), PROXY),
    ]);

    expect(problems).toMatchObject([
      { count: 1, resource: 'shop-back', status: 500 },
    ]);
  });

  it('ties an error to the only request that failed near it', async () => {
    const { problems } = await sorted([
      thrown(0, 'orders'),
      failed(0.2, 'orders'),
    ]);

    expect(problems).toMatchObject([{ count: 1, route: 'GET /api/orders' }]);
  });

  it('ties one failure after the other when each has its own error', async () => {
    const { problems } = await sorted([
      thrown(0, 'orders'),
      failed(0.01, 'orders'),
      thrown(0.1, 'clients'),
      failed(0.11, 'clients'),
    ]);

    expect(problems).toHaveLength(2);
    for (const { route, text } of problems) {
      expect(text).toContain(`cannot read ${route?.split('/').pop()}`);
    }
  });

  const tooLarge = (rest: JsonObject = {}) => [
    lineAt(
      0,
      pinoLine(50, 'too large', {
        err: { type: 'PayloadError', message: 'too large', status: 413 },
        ...rest,
      }),
    ),
    lineAt(
      0.01,
      pinoLine(30, 'request completed', {
        req: { method: 'POST', url: '/api/files' },
        res: { statusCode: 413 },
      }),
    ),
    failed(0.02, 'orders'),
  ];

  it('ties an error to the refused request that its line names', async () => {
    const { problems } = await sorted(
      tooLarge({ req: { method: 'POST', url: '/api/files' } }),
    );

    expect(problems).toMatchObject([
      { kind: 'app_error', route: 'GET /api/orders' },
      { kind: 'refused_request', route: 'POST /api/files', count: 1 },
    ]);
    expect(problems[1].text).toContain('PayloadError');
  });

  it('gives no route to an error that may belong to a refusal or to a failure', async () => {
    const { problems } = await sorted(tooLarge());

    expect(
      problems.map(({ kind, route, text }) => [
        kind,
        route,
        text.includes('PayloadError'),
      ]),
    ).toEqual([
      ['app_error', 'GET /api/orders', false],
      ['app_error', undefined, true],
      ['refused_request', 'POST /api/files', false],
    ]);
  });

  it('counts the lines of two pieces as one request only when they are close', async () => {
    const seen = (seconds: number) =>
      lineAt(seconds, accessLine({ path: '/api/orders', status: 500 }), PROXY);

    const together = await sorted([failed(0, 'orders'), seen(0.01)]);
    const later = await sorted([failed(0, 'orders'), seen(60)]);
    const crossed = await sorted([
      failed(0, 'orders'),
      failed(0.01, 'orders'),
      seen(0.02),
      seen(0.03),
    ]);
    const traced = await sorted([
      failed(0, 'orders', { trace_id: 'a' }),
      {
        ...failed(0.01, 'orders', { trace_id: 'b' }),
        resource: 'shop-api',
        pod: 'shop-api-1',
      },
    ]);
    const count = ({ problems }: Awaited<ReturnType<typeof sorted>>) =>
      problems.reduce((sum, problem) => sum + problem.count, 0);

    expect([together, later, crossed, traced].map(count)).toEqual([1, 2, 2, 2]);
  });

  it('ties no error to a request that failed well before or after it', async () => {
    const { problems } = await sorted([
      thrown(0, 'the queue'),
      failed(2, 'orders'),
    ]);

    expect(problems.map(({ route }) => route)).toStrictEqual([
      'GET /api/orders',
      undefined,
    ]);
  });

  it('lets nobody wait for long while it pairs thousands of lines', async () => {
    const name = (index: number) =>
      [index, index / 26, index / 676]
        .map(value => String.fromCharCode(97 + (Math.floor(value) % 26)))
        .join('');
    const each = <T>(make: (index: number) => T) =>
      Array.from({ length: 1_500 }, (_, index) => make(index));
    const asks = (index: number, rest: JsonObject = {}) =>
      failed(20 + index / 100, name(index), { responseTime: 1e7, ...rest });
    const fails = (index: number, rest: JsonObject = {}) =>
      lineAt(
        index / 100,
        pinoLine(50, name(index), {
          err: { message: name(index), status: 500 + index },
          ...rest,
        }),
      );
    const events = await Promise.all(
      [{}, { trace_id: 'a' }].map(rest =>
        eventsOf(
          [
            ...each(index => fails(index, rest)),
            ...each(index => asks(index, rest)),
          ],
          createRedactor(settings),
          [],
        ),
      ),
    );

    // The time of the processor, because a busy test machine stops the process.
    const worked = () => process.cpuUsage().user / 1_000;
    let longest = 0;
    let before = worked();
    const timer = setInterval(() => {
      const now = worked();
      longest = Math.max(longest, now - before);
      before = now;
    }, 5);
    for (const lines of events) {
      await sortEvents(lines, settings);
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    clearInterval(timer);

    expect(longest).toBeLessThan(500);
  }, 60_000);

  it('makes no error of the end of a stack whose start was not read', async () => {
    const { problems } = await sorted([
      lineAt(0, '    at step (/srv/shop/a.js:1:1)'),
    ]);

    expect(problems).toEqual([]);
  });

  // The error of axios and the line of pino-http, as each one writes them.
  const partner = (seconds: number, status: number, said: string, rest = {}) =>
    lineAt(
      seconds,
      pinoLine(50, said, {
        err: {
          type: 'AxiosError',
          message: `Request failed with status code ${status}`,
          stack: `AxiosError: Request failed with status code ${status}\n    at async sync (/srv/shop/sync.js:12:9)`,
          status,
        },
        ...rest,
      }),
    );
  const ended = (level: number, status: number, rest = {}) =>
    lineAt(
      0.002,
      pinoLine(level, 'request errored', {
        req: { id: 7, method: 'POST', url: '/api/orders' },
        res: { statusCode: status },
        err: {
          type: 'Error',
          message: `failed with status code ${status}`,
          stack: `Error: failed with status code ${status}\n    at onResFinished (/app/node_modules/pino-http/logger.js:115:39)`,
        },
        ...rest,
      }),
    );

  it('takes the refusal of another service for an error of the app', async () => {
    const { problems } = await sorted([partner(0, 401, 'the sync failed')]);

    expect(problems).toMatchObject([{ kind: 'app_error', count: 1 }]);
  });

  it.each([
    ['in time alone', 30, {}],
    ['by the trace id', 50, { trace_id: 'a' }],
  ])(
    'shows the refusal of another service as the cause of the request that failed: %s',
    async (_case, level, rest) => {
      const { problems } = await sorted([
        partner(0, 404, 'could not save the order', rest),
        ended(level, 500, rest),
        // Another request of that moment, which the app itself refused.
        lineAt(0.15, accessLine({ path: '/favicon.ico', status: 404 }), PROXY),
      ]);

      expect(problems).toMatchObject([
        {
          kind: 'app_error',
          count: 1,
          status: 500,
          route: 'POST /api/orders',
          text: expect.stringMatching(/could not save the order[^]*code 404/),
        },
        { kind: 'refused_request', status: 404 },
      ]);
    },
  );

  const SAVE = { req: { id: 7, method: 'POST', url: '/api/orders' } };
  const answered = (
    seconds: number,
    method: string,
    url: string,
    statusCode: number,
    rest: JsonObject = {},
  ) =>
    lineAt(
      seconds,
      pinoLine(30, 'request completed', {
        req: { method, url },
        res: { statusCode },
        ...rest,
      }),
    );

  it.each([
    ['names no request', {}, ['GET', '/favicon.ico']],
    ['names its request', SAVE, ['GET', '/favicon.ico']],
    ['names the path that a visitor also calls', SAVE, ['POST', '/api/orders']],
  ])(
    'leaves the cause of a failure with it when a refusal of the same status stands near, and the error %s',
    async (_case, rest, [method, url]) => {
      const { problems } = await sorted([
        partner(0, 404, 'could not save the order', rest),
        ended(30, 500),
        answered(0.05, method, url, 404),
      ]);

      expect(problems).toMatchObject([
        {
          kind: 'app_error',
          count: 1,
          status: 500,
          route: 'POST /api/orders',
          text: expect.stringContaining('could not save the order'),
        },
        {
          kind: 'refused_request',
          route: `${method} ${url}`,
          text: expect.not.stringContaining('could not save'),
        },
      ]);
    },
  );

  it.each([
    ['names nothing', {}, 'GET', '/nope', undefined],
    ['names another method', SAVE, 'GET', '/api/orders', 'POST /api/orders'],
    [
      'names the end of another path',
      SAVE,
      'POST',
      '/x/api/orders',
      'POST /api/orders',
    ],
  ])(
    'makes no refusal of a failure because of what a visitor calls, when the error %s',
    async (_case, rest, method, url, route) => {
      const { problems } = await sorted([
        ...Array.from({ length: 6 }, (_, index) =>
          answered(index / 2 - 1, method, url, 404),
        ),
        partner(0.1, 404, 'the nightly sync failed', rest),
      ]);

      expect(problems).toMatchObject([
        { kind: 'app_error', text: expect.stringContaining('nightly sync') },
        { kind: 'refused_request', count: 6 },
      ]);
      expect(problems[0].route).toBe(route);
      expect(problems[0].status).toBeUndefined();
    },
  );

  it.each([
    ['ends later', 2, {}],
    [
      'has an error of its own',
      0.002,
      { level: 50, err: { type: 'AxiosError', message: 'no such order' } },
    ],
    ['was answered', 0.002, { res: { statusCode: 200 } }],
  ])(
    'makes no refusal of the error that names a request which %s, when a visitor calls the same',
    async (_case, seconds, rest) => {
      const { problems } = await sorted([
        partner(0, 404, 'could not save the order', SAVE),
        answered(0.05, 'POST', '/api/orders', 404),
        answered(seconds, 'POST', '/api/orders', 500, rest),
      ]);

      const cause = problems.find(({ text }) =>
        text.includes('could not save'),
      );
      expect(cause).toMatchObject({
        kind: 'app_error',
        route: 'POST /api/orders',
      });
      expect(
        problems.filter(({ kind }) => kind === 'refused_request'),
      ).toMatchObject([{ status: 404, count: 1 }]);
    },
  );

  it.each([
    ['another person saves two seconds later', 2, 201],
    ['the same button was clicked twice', -0.3, 201],
    ['another person asked for it a moment before', -0.1, 200],
  ])('leaves a refusal as one when %s', async (_case, seconds, statusCode) => {
    const { problems } = await sorted(
      [
        partner(0, 400, 'the date is missing', SAVE),
        answered(0.002, 'POST', '/api/orders', 400),
        answered(seconds, 'POST', '/api/orders', statusCode),
      ].sort((a, b) => a.time - b.time),
    );

    expect(problems).toMatchObject([
      {
        kind: 'refused_request',
        status: 400,
        count: 1,
        text: expect.stringContaining('the date is missing'),
      },
    ]);
  });

  it('ties an error of a failure by its time among the requests of one trace', async () => {
    const trace = { trace_id: 'a' };
    const { problems } = await sorted([
      partner(0, 500, 'could not save the order', trace),
      failed(0.01, 'orders', trace),
      answered(0.2, 'GET', '/favicon.ico', 404, trace),
    ]);

    expect(problems).toMatchObject([
      {
        kind: 'app_error',
        route: 'GET /api/orders',
        text: expect.stringContaining('could not save the order'),
      },
      { kind: 'refused_request' },
    ]);
  });

  it('makes no refusal of a failure by time alone among the requests of one trace', async () => {
    const trace = { trace_id: 'a' };
    const { problems } = await sorted([
      partner(0, 404, 'could not save the order', trace),
      answered(0.01, 'GET', '/favicon.ico', 404, trace),
      failed(0.1, 'orders', trace),
    ]);

    expect(
      problems.map(({ kind, route, text }) => [
        kind,
        route,
        text.includes('could not save the order'),
      ]),
    ).toEqual([
      ['app_error', 'GET /api/orders', false],
      ['app_error', undefined, true],
      ['refused_request', 'GET /favicon.ico', false],
    ]);
  });

  it('calls an error a refusal only when the person got that answer', async () => {
    const { problems } = await sorted([
      partner(0, 409, 'the order exists', { trace_id: 'a' }),
      ended(30, 409, { trace_id: 'a' }),
    ]);

    expect(problems).toMatchObject([
      {
        kind: 'refused_request',
        status: 409,
        text: expect.stringContaining('the order exists'),
      },
    ]);
  });

  it('calls no error a refusal when its request was answered, whatever status it holds', async () => {
    const { problems } = await sorted([
      partner(0, 200, 'the partner sent no order', { trace_id: 'a' }),
      answered(0.01, 'POST', '/api/orders', 200, { trace_id: 'a' }),
    ]);

    expect(problems).toMatchObject([
      { kind: 'app_error', status: 200, route: 'POST /api/orders' },
    ]);
  });

  it.each([
    [50, 200],
    // pino-http writes at this level also when the request had an error.
    [30, 200],
    [30, 304],
  ])(
    'shows the error of a request whose answer had begun, at level %s with status %s',
    async (level, statusCode) => {
      const { problems, requests } = await sorted([
        lineAt(
          0,
          pinoLine(level, 'request errored', {
            req: { method: 'GET', url: '/stream' },
            res: { statusCode },
            err: {
              type: 'TypeError',
              message: 'no price',
              stack: 'TypeError: no price\n    at total (/srv/shop/a.js:4:9)',
            },
          }),
        ),
        answered(1, 'GET', '/stream', statusCode),
        answered(2, 'GET', '/stream', statusCode, { err: null }),
      ]);

      expect(problems).toMatchObject([
        {
          kind: 'app_error',
          count: 1,
          route: 'GET /stream',
          status: statusCode,
          text: expect.stringContaining('no price'),
        },
      ]);
      expect(requests).toHaveLength(3);
    },
  );

  it('shows both of two jobs that fail with the same error', async () => {
    const job = (seconds: number, said: string, line: number) =>
      lineAt(
        seconds,
        pinoLine(50, said, {
          err: {
            type: 'TypeError',
            message: 'fetch failed',
            stack: `TypeError: fetch failed\n    at async /srv/shop/jobs.js:${line}:9`,
          },
        }),
      );
    const { problems } = await sorted([
      job(0, 'could not load the prices', 12),
      job(600, 'could not send the invoices', 97),
    ]);

    expect(problems).toMatchObject([
      { count: 1, text: expect.stringContaining('send the invoices') },
      { count: 1, text: expect.stringContaining('load the prices') },
    ]);
  });

  const PYTHON = (said: string, file: string, line: number, error: string) => [
    `ERROR:shop:${said}`,
    'Traceback (most recent call last):',
    `  File "/srv/shop/${file}", line ${line}, in run`,
    '    price = row.get("price")',
    error,
  ];
  const NO_GET = "AttributeError: 'NoneType' object has no attribute 'get'";
  const TIMED_OUT = (said: string, frame: string) => [
    SPRING('ERROR', 'c.e.shop.Jobs', said),
    '',
    'java.net.SocketTimeoutException: Read timed out',
    ...Array.from(
      { length: 6 },
      (_, index) =>
        `\tat java.base/java.net.Socket.read${index}(Socket.java:9)`,
    ),
    `\tat ${frame}`,
  ];

  it.each([
    [
      'Python, by what the app says and the file',
      PYTHON('could not load the prices', 'prices.py', 12, NO_GET),
      PYTHON('could not send the invoices', 'invoices.py', 97, NO_GET),
    ],
    [
      'Python, by the file alone',
      PYTHON('the job failed', 'prices.py', 12, NO_GET),
      PYTHON('the job failed', 'invoices.py', 97, NO_GET),
    ],
    [
      'Spring Boot, by what the app says',
      TIMED_OUT(
        'could not load the prices',
        'com.example.prices.Prices.load(Prices.java:12)',
      ),
      TIMED_OUT(
        'could not send the invoices',
        'com.example.invoices.Invoices.send(Invoices.java:97)',
      ),
    ],
  ])(
    'shows both of two jobs that end with the same error in text: %s',
    async (_case, one, other) => {
      const { problems } = await sorted(
        [one, other, one].flatMap((texts, job) =>
          texts.map((text, index) => lineAt(job * 600 + index / 1e5, text)),
        ),
        settingsWith({ ownCode: [] }),
      );

      expect(problems.map(({ count }) => count)).toEqual([2, 1]);
    },
  );

  // Spring Boot keeps the last 15 characters of the name of a thread.
  it('counts as one kind the same failure in two threads of Spring Boot', async () => {
    const failure = (thread: string) =>
      TIMED_OUT(
        'could not load the prices',
        'com.example.prices.Prices.load(Prices.java:12)',
      ).map(text => text.replace('nio-8080-exec-1', thread));
    const { problems } = await sorted(
      [failure('nio-8080-exec-1'), failure('io-8080-exec-10')].flatMap(
        (texts, job) => texts.map(text => lineAt(job * 60, text)),
      ),
    );

    expect(problems).toMatchObject([{ count: 2 }]);
  });

  // As Python wrote them, one after the other: logging, and wsgiref for the access lines.
  it('keeps apart two requests that fail one after the other in Python', async () => {
    const request = (path: string) => [
      ...PYTHON(`Exception on ${path} [POST]`, 'app.py', 5, "KeyError: 'id'"),
      `10.0.0.9 - - [04/Mar/2026 17:00:00] "POST ${path} HTTP/1.1" 500 2`,
    ];
    const { problems, requests } = await sorted(
      [...request('/api/orders'), ...request('/api/clients')].map(
        (text, index) => lineAt(index / 2_500, text),
      ),
    );

    expect(requests).toHaveLength(2);
    for (const path of ['/api/orders', '/api/clients']) {
      const own = problems.filter(({ text }) => text.includes(`on ${path} [`));
      expect(own).toMatchObject([{ kind: 'app_error', count: 1 }]);
      expect([undefined, `POST ${path}`]).toContain(own[0].route);
    }
  });

  it.each([
    ['2026-03-04 17:00:00,123 ERROR could not send the invoice'],
    ['ERROR:shop:could not send the invoice'],
  ])('joins no new line of a logger to the error before it: %s', async line => {
    const { problems } = await sorted([
      lineAt(0, "KeyError: 'id'"),
      lineAt(0.001, line),
    ]);

    expect(problems).toHaveLength(2);
  });

  it('counts once a failure whose exception is a class inside another one', async () => {
    const { problems } = await sorted([
      ...servlet(
        0,
        'org.springframework.web.client.HttpClientErrorException$NotFound: 404 : [no body]',
        'com.example.shop.Prices.load(Prices.java:12)',
      ),
      lineAt(
        0.005,
        accessLine({ method: 'POST', path: '/api/orders', status: 500 }),
        PROXY,
      ),
    ]);

    expect(problems).toMatchObject([
      { kind: 'app_error', count: 1, route: 'POST /api/orders', status: 500 },
    ]);
    expect(problems[0].text).toContain('Prices.java:12');
  });

  it('takes a line without a level that names such a class for an error', async () => {
    const { problems } = await sorted([
      lineAt(0, 'sync: com.example.shop.PartnerException$NotFound: no order'),
    ]);

    expect(problems).toMatchObject([{ kind: 'app_error', count: 1 }]);
  });

  it('counts once a start of Spring that fails with a cause of several lines', async () => {
    const { problems } = await sorted(
      [
        SPRING('ERROR', 'o.s.boot.SpringApplication', 'Application run failed'),
        '',
        "org.springframework.beans.factory.BeanCreationException: Error creating bean with name 'flywayInitializer'",
        '\tat org.springframework.beans.factory.support.A.b(A.java:1)',
        'Caused by: org.flywaydb.core.internal.exception.FlywayMigrateException: Failed to execute script V3__price.sql',
        '------------------------------------------',
        'SQL State  : 42P01',
        'Message    : ERROR: relation "orders" does not exist',
        '\tat org.flywaydb.core.Flyway.migrate(Flyway.java:1)',
        '\t... 20 common frames omitted',
      ].map((text, index) => lineAt(index / 1e5, text)),
    );

    expect(problems).toMatchObject([{ kind: 'app_error', count: 1 }]);
  });

  it('takes an error line that says nothing for no problem', async () => {
    const { problems } = await sorted([
      lineAt(0, SPRING('ERROR', 'o.s.b.d.LoggingFailureAnalysisReporter', '')),
      lineAt(60, pinoLine(50, '')),
      lineAt(120, pinoLine(50, '', { order: 7 })),
    ]);

    expect(problems).toMatchObject([
      { count: 1, text: expect.stringContaining('"order":7') },
    ]);
  });

  it.each([
    '2026-03-04 17:02:00 ERROR could not save the order :',
    'ERROR payment failed for customer Bob :',
    SPRING('ERROR', 'c.e.s.Orders', 'Error saving the order : '),
    SPRING('ERROR', 'c.e.s.Orders', 'could not save [7] order : '),
    pinoLine(50, 'could not save the order : '),
  ])('counts an error whose message ends with a colon: %s', async line => {
    const { problems } = await sorted([lineAt(0, line)]);

    expect(problems).toMatchObject([{ kind: 'app_error', count: 1 }]);
  });

  it.each([
    [
      'the same line again',
      ['Error: order not found', 'Error: order not found'],
      2,
    ],
    [
      'an error with a message of several lines',
      [
        "Error: Cannot find module '/srv/shop/a.js'",
        'Require stack:',
        '- /srv/shop/index.js',
        '    at Module._load (node:internal/modules/cjs/loader:1:1)',
      ],
      1,
    ],
    [
      'two stacks',
      [
        'Error: first',
        '    at a (/srv/shop/a.js:1:1)',
        'Error: second',
        '    at b (/srv/shop/b.js:1:1)',
      ],
      2,
    ],
  ])('counts %s right', async (_case, texts, count) => {
    const { problems } = await sorted(
      texts.map((text, index) => lineAt(index / 1000, text)),
    );

    expect(problems.reduce((sum, one) => sum + one.count, 0)).toBe(count);
  });

  it('counts a failure once when only the proxy writes the request', async () => {
    const { problems } = await sorted([
      lineAt(
        0,
        JSON.stringify({
          log: { level: 'ERROR' },
          message: 'request failed',
          error: { type: 'java.lang.IllegalStateException' },
        }),
      ),
      lineAt(
        0.01,
        accessLine({ method: 'POST', path: '/api/orders', status: 500 }),
        PROXY,
      ),
    ]);

    expect(problems).toMatchObject([
      { kind: 'app_error', count: 1, resource: 'shop-back', status: 500 },
    ]);
  });

  it('joins a stack to the warning before it, so the noise of an agent stays whole', async () => {
    const stack = (time: number) => [
      lineAt(time, 'java.net.SocketTimeoutException: timeout'),
      lineAt(time, '\tat okhttp3.internal.http2.Http2Stream.take(Http2.kt:1)'),
    ];
    const { problems, noise } = await sorted([
      lineAt(
        0,
        '[otel.javaagent 2026-03-04 17:00:00:123 +0000] [OkHttp] WARN io.opentelemetry.exporter.internal.http.HttpExporter - Failed to export spans.',
      ),
      ...stack(0),
      lineAt(20, '2026-03-04 17:00:20.000 WARN 1 --- Could not call the bank'),
      ...stack(20),
    ]);

    expect(noise).toBe(1);
    expect(problems).toMatchObject([{ kind: 'app_error', count: 1 }]);
    expect(problems[0].text).toContain('Could not call the bank');
  });

  it('shows an error whose stack passes through the telemetry agent', async () => {
    const { problems, noise } = await sorted([
      lineAt(0, 'java.lang.IllegalStateException: no month'),
      lineAt(0, '\tat com.example.shop.Months.close(Months.java:88)'),
      lineAt(0, '\tat io.opentelemetry.javaagent.Advice.run(Advice.java:1)'),
    ]);

    expect(noise).toBe(0);
    expect(problems).toMatchObject([{ kind: 'app_error', count: 1 }]);
  });

  it('keeps the lines of a stack together with an empty line after the first', async () => {
    const { problems } = await sorted([
      lineAt(0, '2026-03-04 17:00:00.000 ERROR 1 --- Servlet.service() failed'),
      lineAt(0, ''),
      lineAt(0, 'java.lang.NullPointerException: value is null'),
      lineAt(0, '\tat com.example.shop.Values.read(Values.java:12)'),
    ]);

    expect(problems).toHaveLength(1);
    expect(problems[0].text).toContain('Values.java:12');
  });

  it('reads no level out of an object that a visitor sent', async () => {
    const { problems } = await sorted([
      lineAt(0, '{"msg":"order received","__proto__":{"level":50}}'),
    ]);

    expect(problems).toEqual([]);
  });

  it('reads the requests of the Elastic Common Schema', async () => {
    const { problems, requests } = await sorted([
      lineAt(
        0,
        JSON.stringify({
          'log.level': 'info',
          http: { request: { method: 'POST' }, response: { status_code: 500 } },
          url: { path: '/api/orders' },
          message: 'request completed',
        }),
      ),
    ]);

    expect(requests).toHaveLength(1);
    expect(problems).toMatchObject([
      { kind: 'app_error', route: 'POST /api/orders', status: 500 },
    ]);
  });

  it('looks in a long period for every level that is a failure', () => {
    const patterns = problemPatterns(settings).map(fromLoki);

    for (const line of [
      '{"levelname":"CRITICAL","message":"the price database is gone"}',
      '{"level":"emerg","msg":"cannot go on"}',
      '2026/03/04 17:00:00 [crit] 29#29: *7 no space left on device',
      '{"http":{"response":{"status_code":500}},"message":"done"}',
      '[2026/03/04 17:00:00] [director.go:85] Invalid redirect provided in rd querystring parameter: x',
    ]) {
      expect(patterns.some(pattern => pattern.test(line))).toBe(true);
    }
  });

  it.each([
    '{"level":"err","msg":"cannot save"}',
    '{"level":"CRIT","msg":"cannot save"}',
    '{"level": 50, "msg": "cannot save"}',
    '{"level":55,"msg":"cannot save"}',
    '{"level":100,"msg":"cannot save"}',
    '{"log.level":50,"msg":"cannot save"}',
    '{"severity": "alert", "msg": "cannot save"}',
    '{"levelname":50,"message":"cannot save"}',
    '{"req":{"method":"GET","url":"/a"},"status":"500"}',
    '{"request": {"method": "GET", "url": "/a"}, "status": 500}',
    'level=err msg="cannot save"',
    'ts=1 level=crit msg="cannot save"',
    'level=emerg',
    'level="alert" msg="cannot save"',
    'level=err,msg=cannot save',
  ])(
    'looks in a long period for each line that is a problem: %s',
    async line => {
      const patterns = problemPatterns(settings).map(fromLoki);
      const { problems } = await sorted([lineAt(0, line)]);

      expect(problems).toHaveLength(1);
      expect(patterns.some(pattern => pattern.test(line))).toBe(true);
    },
  );

  it('leaves out of a long period only the visitors that are no problem', async () => {
    const line = (status: number, seconds: number) =>
      accessLine({ path: '/prices', status, user: '-', seconds });
    const { problems } = await sorted([lineAt(0, line(499, 12), PROXY)]);

    expect(problems).toMatchObject([{ kind: 'unreachable', status: 499 }]);
    expect(line(499, 12)).not.toMatch(fromLoki(REFUSED_VISITOR));
    expect(line(403, 0.1)).toMatch(fromLoki(REFUSED_VISITOR));
  });

  it('reads a JSON line that was cut in the middle of its stack', async () => {
    const whole = pinoLine(50, 'x', {
      err: { type: 'TypeError', message: 'no total', stack: NODE_STACK },
    });
    const { problems } = await sorted([
      lineAt(0, whole.slice(0, whole.indexOf('Layer.handle'))),
    ]);

    expect(problems).toMatchObject([{ kind: 'app_error' }]);
    expect(problems[0].text).toContain('/srv/shop/orders.js:42:18');
  });
});

describe('a proxy or web server in front of the app', () => {
  const upstream = (reason: string) =>
    `[2026/03/04 17:00:00] [error_page.go:91] Error proxying to upstream server: ${reason}`;
  const caddy = (status: number, msg: string) =>
    JSON.stringify({
      level: 'error',
      logger: 'http.log.error',
      msg,
      request: { remote_ip: '10.0.0.9', method: 'POST', uri: '/api/orders' },
      duration: 0.001,
      status,
    });

  it('blames no code when the web server does not reach the app, and counts it once', async () => {
    const { problems } = await sorted([
      lineAt(0, caddy(502, 'dial tcp 10.0.0.1:3000: connection refused'), {
        ...PROXY,
        container: 'app',
      }),
      lineAt(
        0.001,
        accessLine({ method: 'POST', path: '/api/orders', status: 502 }),
        PROXY,
      ),
    ]);

    expect(problems).toMatchObject([{ kind: 'unreachable', count: 1 }]);
    // The piece that was away is not the one that wrote the line.
    expect(problems[0].resource).toBeUndefined();
  });

  const WEB = { ...PROXY, container: 'web' };
  const byDefault = settingsWith({ startFailures: undefined });
  const SPRING_WARNING = (said: string) =>
    `2026-03-04T17:00:00.000Z  WARN 1 --- [shop] [nio-8080-exec-1] .w.s.m.s.DefaultHandlerExceptionResolver : Resolved [org.springframework.web.servlet.resource.NoResourceFoundException: ${said}]`;
  /** The access line that Caddy writes for the same request as its error line. */
  const caddyAccess = (status: number, rest: JsonObject = {}) =>
    JSON.stringify({
      level: status >= 500 ? 'error' : 'info',
      logger: 'http.log.access',
      msg: 'handled request',
      request: {
        remote_ip: '10.0.0.9',
        method: 'POST',
        uri: '/api/orders',
        headers: { 'User-Agent': ['Mozilla/5.0'] },
      },
      duration: 0.001,
      status,
      ...rest,
    });

  it('counts once a request for which Caddy writes why it failed and an access line', async () => {
    const refused = 'dial tcp 10.0.0.1:3000: connect: connection refused';
    const result = await sorted(
      [0, 1].flatMap(seconds => [
        lineAt(seconds, caddy(502, refused), WEB),
        lineAt(seconds + 0.0002, caddyAccess(502), WEB),
      ]),
    );

    expect(result.problems).toMatchObject([{ kind: 'unreachable', count: 2 }]);
    expect(summarize(result, 0, 3)).toMatchObject({
      total: 2,
      routes: [{ route: 'POST /api/orders', status: 502, count: 2 }],
    });
  });

  it('counts the requests of the app when Caddy writes only the ones that failed', async () => {
    const saved = (seconds: number) =>
      lineAt(
        seconds,
        pinoLine(30, 'request completed', {
          req: { method: 'POST', url: '/api/orders' },
          res: { statusCode: 201 },
        }),
      );
    const result = await sorted([
      ...Array.from({ length: 5 }, (_, index) => saved(index)),
      lineAt(9, caddy(502, 'connection refused'), WEB),
    ]);

    expect(summarize(result, 0, 3)).toMatchObject({ total: 6 });
  });

  it('takes no check of the kubelet for a person, whatever its path is', async () => {
    const agent = 'kube-probe/1.33';
    const { requests, activity, visitors } = await sorted([
      lineAt(
        0,
        accessLine({ path: '/', status: 200, agent, user: '-' }),
        PROXY,
      ),
      lineAt(
        1,
        caddyAccess(200, {
          request: {
            method: 'GET',
            uri: '/',
            headers: { 'User-Agent': [agent] },
          },
        }),
        WEB,
      ),
      lineAt(
        2,
        `10.0.0.1 - - [04/Mar/2026:17:00:00 +0000] "GET / HTTP/1.1" 200 896 "-" "${agent}"`,
        WEB,
      ),
    ]);

    expect(requests).toEqual([]);
    expect(activity).toEqual([]);
    expect(visitors).toBe(0);
  });

  const nginx = (said: string, level = 'error') =>
    `2026/03/04 17:00:00 [${level}] 29#29: *7 ${said}, client: 10.0.0.9, server: _, request: "POST /api/orders HTTP/1.1", host: "shop.example.com"`;
  const common = (status: number, user = '-', request?: string) =>
    `10.0.0.9 - ${user} [04/Mar/2026:17:00:00 +0000] "${
      request ?? 'POST /api/orders HTTP/1.1'
    }" ${status} 157 "-" "Mozilla/5.0"`;

  it.each([
    [
      'the piece behind cut the connection',
      'recv() failed (104: Connection reset by peer) while reading response header from upstream',
    ],
    [
      'the piece behind has no address',
      'back could not be resolved (3: Host not found)',
    ],
  ])('reads in the log of nginx that %s', async (_case, said) => {
    const { problems } = await sorted([
      lineAt(0, nginx(said), WEB),
      lineAt(0.001, common(502), WEB),
    ]);

    expect(problems).toMatchObject([{ kind: 'unreachable', count: 1 }]);
  });

  it('reads in the log of nginx that it did not start', async () => {
    const { problems } = await sorted([
      lineAt(
        0,
        '2026/03/04 17:00:00 [emerg] 1#1: host not found in upstream "back" in /etc/nginx/nginx.conf:2',
        WEB,
      ),
    ]);

    expect(problems).toMatchObject([{ kind: 'did_not_start', count: 1 }]);
  });

  it.each([
    ['nginx', common(499)],
    ['Caddy', caddyAccess(499)],
  ])('calls no refusal a person who left, for %s', async (_case, line) => {
    const result = await sorted([lineAt(0, line, WEB)]);

    expect(result.problems).toEqual([]);
    expect(summarize(result, 0, 3).routes).toMatchObject([
      { status: 499, leftBeforeAnswer: true },
    ]);
  });

  // Real lines of nginx, uvicorn, morgan and gin.
  it.each([
    ['a path', 'INFO:     10.0.0.9:5000 - "GET /ERROR HTTP/1.1" 404 Not Found'],
    ['a path of morgan', 'GET /ERROR 404 0.512 ms - 144'],
    [
      'the name of a browser, in a format of its own',
      '10.0.0.9 "GET / HTTP/1.1" 200 12ms "x ERROR payment is down"',
    ],
    [
      'a path of gin',
      '[GIN] 2026/03/04 - 17:00:00 | 404 | 1.2µs | 10.0.0.9 | GET "/ERROR"',
    ],
    ['a path in a message', pinoLine(30, 'Route GET:/EADDRINUSE not found')],
    [
      'a name that a person typed',
      common(200, 'ERROR payment service [is down', 'GET / HTTP/1.1'),
    ],
    [
      'a request with spaces',
      common(400, '-', 'GET /a ERROR payment service is down HTTP/1.1'),
    ],
    ['what is no request', common(400, '-', 'ERROR payment')],
    [
      'a path with a quote',
      nginx(
        'open() "/usr/share/nginx/html/a" while connecting to upstream" failed (2: No such file or directory)',
      ),
    ],
    ['a start in a word', pinoLine(30, 'no result for EADDRINUSE')],
  ])('makes no failure of %s', async (_case, line) => {
    const { problems } = await sorted(
      [lineAt(0, line, WEB)],
      settingsWith({ startFailures: ['EADDRINUSE'] }),
    );

    expect(problems.filter(({ kind }) => kind !== 'refused_request')).toEqual(
      [],
    );
  });

  it.each([
    [
      'a warning of Spring that quotes a path',
      SPRING_WARNING('No static resource APPLICATION FAILED TO START.'),
    ],
    [
      'an error that quotes what was sent',
      pinoLine(50, 'bad request', {
        err: {
          type: 'SyntaxError',
          message: '"EADDRINUSE Cannot find module" is not valid JSON',
        },
      }),
    ],
    [
      'a line that was cut before its request',
      `10.0.0.9 - ERROR APPLICATION FAILED TO START ${'x'.repeat(64_000)}`,
    ],
  ])('makes no failed start of %s', async (_case, line) => {
    const { problems } = await sorted(
      [lineAt(0, line.slice(0, 64_000), WEB)],
      byDefault,
    );

    expect(problems.filter(({ kind }) => kind === 'did_not_start')).toEqual([]);
  });

  it.each([
    'Error: listen EADDRINUSE: address already in use :::3000',
    "Error: Cannot find module '/srv/shop/index.js'",
  ])('knows by default a start that failed: %s', async line => {
    const { problems } = await sorted([lineAt(0, line)], byDefault);

    expect(problems).toMatchObject([{ kind: 'did_not_start', count: 1 }]);
  });

  const MISSING = {
    err: {
      type: 'Error',
      message: "Cannot find module './locales/xx'",
      stack:
        "Error: Cannot find module './locales/xx'\n    at load (/srv/a.js:1:1)",
    },
  };
  const ASKED = { req: { method: 'GET', url: '/xx/home' } };
  const answered = (status: number, rest: JsonObject = {}) =>
    lineAt(
      0.001,
      pinoLine(30, 'request errored', {
        ...ASKED,
        res: { statusCode: status },
        ...rest,
      }),
    );

  it.each([
    [
      'names the request',
      [lineAt(0, pinoLine(50, 'x', { ...ASKED, ...MISSING })), answered(500)],
    ],
    [
      'has its trace id',
      [
        lineAt(0, pinoLine(50, 'x', { ...MISSING, trace_id: 'a' })),
        answered(500, { trace_id: 'a' }),
      ],
    ],
    ['is the request itself', [answered(500, MISSING)]],
  ])(
    'does not say that the app failed to start when the line %s',
    async (_case, lines) => {
      const { problems } = await sorted(lines, byDefault);

      expect(problems).toMatchObject([
        { kind: 'app_error', route: 'GET /xx/home', count: 1 },
      ]);
    },
  );

  it.each([
    ['names the request', ASKED, [], 'GET /xx/home'],
    [
      'has its trace id',
      { trace_id: 'a' },
      [answered(200, { trace_id: 'a' })],
      'GET /xx/home',
    ],
  ])(
    'counts a failure of the app in a line with no level that %s',
    async (_case, rest, others, route) => {
      const { problems } = await sorted(
        [
          lineAt(
            0,
            JSON.stringify({
              msg: "Cannot find module './locales/xx'",
              ...rest,
            }),
          ),
          ...others,
        ],
        byDefault,
      );

      expect(problems).toMatchObject([{ kind: 'app_error', route, count: 1 }]);
    },
  );

  it('still says so when the line has a trace id and belongs to no request', async () => {
    const { problems } = await sorted(
      [lineAt(0, pinoLine(50, 'x', { ...MISSING, trace_id: 'a' }))],
      byDefault,
    );

    expect(problems).toMatchObject([{ kind: 'did_not_start' }]);
  });

  it('takes no word of a line that was cut for a failure', async () => {
    const { problems } = await sorted([
      lineAt(0, `10.0.0.9 - ERROR ${'x'.repeat(64_000)}`.slice(0, 64_000), WEB),
    ]);

    expect(problems).toEqual([]);
  });

  it('hides no failure because of what a visitor asked for', async () => {
    const { problems, requests, noise } = await sorted([
      lineAt(
        0,
        nginx('open() "/srv/a" context canceled" failed (2: No such file)'),
        WEB,
      ),
      lineAt(0.1, common(502), WEB),
      lineAt(60, common(200, 'x'), WEB),
      lineAt(90, pinoLine(50, 'cannot save: GET /x?a=OTLPExporterError')),
    ]);

    expect(noise).toBe(0);
    expect(problems).toMatchObject([{}, { status: 502 }]);
    expect(summarize({ requests, cancelled: new Set() }, 0, 3)).toMatchObject({
      total: 2,
    });
  });

  it('hides only the request of the person who left', async () => {
    const { problems, noise } = await sorted([
      lineAt(0, upstream('context canceled'), PROXY),
      lineAt(0, accessLine({ path: '/api/a', status: 502 }), PROXY),
      lineAt(0.1, accessLine({ path: '/api/b', status: 502 }), PROXY),
    ]);

    expect(noise).toBe(2);
    expect(problems).toMatchObject([{ route: 'GET /api/b', count: 1 }]);
  });

  // oauth2-proxy v7.15.6 writes the reason first (ProxyErrorHandler in
  // error_page.go) and the request when it has ended (request_logger.go).
  it.each([
    ['context canceled', { route: 'GET /x', status: 502 }],
    ['connection refused', { route: 'POST /api/orders', status: 502 }],
  ])(
    'explains with "%s" the request that ends next, and not the failure before it',
    async (reason, other) => {
      const result = await sorted([
        lineAt(
          0,
          accessLine({ method: 'POST', path: '/api/orders', status: 502 }),
          PROXY,
        ),
        lineAt(0.1, upstream(reason), PROXY),
        lineAt(0.1002, accessLine({ path: '/x', status: 502 }), PROXY),
      ]);
      const app = result.problems.filter(({ kind }) => kind === 'app_error');
      const cancelled = [...result.cancelled].map(({ request }) => request);

      expect(app).toMatchObject([{ route: 'POST /api/orders', count: 1 }]);
      expect(cancelled.map(request => request?.route)).toEqual(
        other.route === 'GET /x' ? ['GET /x'] : [],
      );
    },
  );

  it('keeps a failure whose own reason stands before the one of a cancelled request', async () => {
    const { problems } = await sorted([
      lineAt(0, upstream('connection refused'), PROXY),
      lineAt(
        0.001,
        accessLine({ method: 'POST', path: '/api/orders', status: 502 }),
        PROXY,
      ),
      lineAt(0.002, upstream('context canceled'), PROXY),
      lineAt(0.003, accessLine({ path: '/x', status: 502 }), PROXY),
    ]);

    expect(problems).toMatchObject([
      { kind: 'unreachable', route: 'POST /api/orders', count: 1 },
    ]);
  });

  // It writes the reason to stderr and the request to stdout, and the container
  // runtime gives each its own time: 3 in 100 had the reason a millisecond late.
  it('takes for cancelled a request whose reason got a slightly later time', async () => {
    const { problems, noise } = await sorted([
      lineAt(0, accessLine({ path: '/x', status: 502 }), PROXY),
      lineAt(0.001, upstream('context canceled'), PROXY),
    ]);

    expect(problems).toEqual([]);
    expect(noise).toBe(2);
  });

  it.each([
    ['context canceled', []],
    ['connection refused', [{ kind: 'unreachable', route: 'GET /x' }]],
  ])(
    'gives "%s" to the request just before it when none follows',
    async (reason, expected) => {
      const { problems } = await sorted([
        lineAt(0, accessLine({ path: '/x', status: 502 }), PROXY),
        lineAt(0.008, upstream(reason), PROXY),
      ]);

      expect(problems).toHaveLength(expected.length);
      expect(problems).toMatchObject(expected);
    },
  );

  it('keeps a failure that follows a cancelled request whose reason came late', async () => {
    const { problems } = await sorted([
      lineAt(0, accessLine({ path: '/x', status: 502 }), PROXY),
      lineAt(0.008, upstream('context canceled'), PROXY),
      lineAt(0.1, upstream('connection refused'), PROXY),
      lineAt(
        0.101,
        accessLine({ method: 'POST', path: '/api/orders', status: 502 }),
        PROXY,
      ),
    ]);

    expect(problems).toMatchObject([
      { kind: 'unreachable', route: 'POST /api/orders', count: 1 },
    ]);
  });

  it('keeps an error of the app that a cancelled call caused', async () => {
    const { problems } = await sorted([
      lineAt(0, pinoLine(50, 'context canceled while saving the invoice')),
      lineAt(60, caddy(499, 'context canceled'), PROXY),
    ]);

    expect(problems).toMatchObject([
      { kind: 'app_error', resource: 'shop-back', count: 1 },
    ]);
  });

  it('keeps a real failure next to the housekeeping of the proxy', async () => {
    const { problems } = await sorted([
      lineAt(0, accessLine({ path: '/api/a', status: 502 }), PROXY),
      lineAt(
        0.1,
        '[2026/03/04 17:00:00] [oauthproxy.go:1095] No valid authentication in request. Access Denied.',
        PROXY,
      ),
    ]);

    // Without a word of the proxy about the piece behind it, the app itself answered 502.
    expect(problems).toMatchObject([
      { kind: 'app_error', status: 502, count: 1 },
    ]);
  });

  it.each([
    [9.9, []],
    [10.1, ['unreachable']],
  ])('judges a person who left after %p seconds', async (seconds, expected) => {
    const { problems } = await sorted([
      lineAt(0, upstream('context canceled'), PROXY),
      lineAt(
        0,
        accessLine({ path: '/api/import', status: 502, seconds }),
        PROXY,
      ),
    ]);

    expect(problems.map(({ kind }) => kind)).toEqual(expected);
  });

  it('explains with what a proxy says only its own requests', async () => {
    const other = { ...PROXY, pod: 'shop-front-2' };
    const failed = (from: typeof PROXY) =>
      lineAt(0, accessLine({ path: '/api/a', status: 502 }), from);

    const left = await sorted([
      lineAt(0, upstream('context canceled'), PROXY),
      failed(other),
    ]);
    const away = await sorted([
      lineAt(0, upstream('connection refused'), PROXY),
      failed(other),
    ]);

    expect(left.problems).toMatchObject([{ kind: 'app_error', status: 502 }]);
    expect(away.problems).toMatchObject([
      { kind: 'app_error', status: 502 },
      { kind: 'unreachable' },
    ]);
  });

  it('gives the reason of the proxy to the request that ended with it', async () => {
    const { problems } = await sorted([
      lineAt(0, upstream('connection refused'), PROXY),
      lineAt(0.001, accessLine({ path: '/api/a', status: 500 }), PROXY),
      lineAt(0.002, accessLine({ path: '/api/b', status: 502 }), PROXY),
    ]);

    expect(problems).toMatchObject([
      { kind: 'app_error', route: 'GET /api/a' },
      { kind: 'unreachable', route: 'GET /api/b' },
    ]);
  });

  it('ties no error of the app to a request that has its reason already', async () => {
    const { problems } = await sorted([
      lineAt(0, upstream('connection refused'), PROXY),
      lineAt(0.001, accessLine({ path: '/api/a', status: 502 }), PROXY),
      lineAt(0.002, pinoLine(50, 'the queue is full')),
    ]);

    expect(problems).toMatchObject([
      { kind: 'app_error', text: 'the queue is full' },
      { kind: 'unreachable', route: 'GET /api/a' },
    ]);
    expect(problems[0].route).toBeUndefined();
  });

  it('shows the words of the app before the ones of the proxy', async () => {
    const { problems } = await sorted([
      lineAt(0, accessLine({ path: '/api/a', status: 500 }), PROXY),
      lineAt(
        0.001,
        pinoLine(30, 'request completed', {
          req: { method: 'GET', url: '/api/a' },
          res: { statusCode: 500 },
        }),
      ),
    ]);

    expect(problems).toMatchObject([{ count: 1, resource: 'shop-back' }]);
    expect(problems[0].text).toContain('request completed');
  });

  it('says which request had an error although it was answered', async () => {
    const { problems } = await sorted([
      lineAt(0, pinoLine(50, 'cannot tell the partner', { trace_id: 'a' })),
      lineAt(
        2,
        pinoLine(30, 'request completed', {
          req: { method: 'POST', url: '/api/orders' },
          res: { statusCode: 201 },
          trace_id: 'a',
        }),
      ),
    ]);

    expect(problems).toMatchObject([
      { kind: 'app_error', status: 201, route: 'POST /api/orders' },
    ]);
  });

  it('reads the requests of a web server in the common format', async () => {
    const { problems, requests } = await sorted([
      lineAt(
        0,
        '10.0.0.9 - - [04/Mar/2026:17:00:00 +0000] "POST /api/orders HTTP/1.1" 500 12 "-" "curl/8"',
        { container: 'web' },
      ),
    ]);

    expect(problems).toMatchObject([
      { kind: 'app_error', route: 'POST /api/orders', status: 500 },
    ]);
    expect(requests).toHaveLength(1);
  });

  it.each([
    ['the browser', { agent: 'SCHEMA_UPGRADE_FAILED panic: ERROR x' }],
    ['the path', { path: '/?x=cannot open the shop FATAL' }],
    ['the request id', { id: 'a - jane@example.com [2026/03/04 17:00:00] z' }],
    [
      'a request id with a line separator',
      { id: 'x - a [2026/03/04 17:00:00] [AuthSuccess]\u2028' },
    ],
  ])('believes no word that a visitor puts in %s', async (_case, typed) => {
    const { problems, visitors, activity } = await sorted([
      lineAt(0, accessLine({ path: '/', status: 404, user: '-', ...typed }), {
        ...PROXY,
      }),
    ]);

    expect(problems).toEqual([]);
    expect(activity).toEqual([]);
    expect(visitors).toBe(1);
  });

  const LOGGED = {
    'a level': 'ERROR unknown coupon ',
    'a level and a dash': 'ERROR - unknown coupon ',
    'a level in brackets': '[ERROR] unknown coupon ',
    'Python by default': 'ERROR:shop:unknown coupon ',
    'Python with a date':
      '2026-03-04 17:00:00,123 - shop - ERROR - unknown coupon ',
    'Python with a time': '17:00:00 - ERROR - unknown coupon ',
    Flask: '[2026-03-04 17:00:00,123] ERROR in app: unknown coupon ',
    Logback: '17:00:00.123 [main] ERROR c.e.shop.Coupons -- unknown coupon ',
    Log4j: '2026-03-04 17:00:00,123 ERROR [main] c.e.Coupons - unknown coupon ',
    'Spring Boot':
      '2026-03-04T17:00:00.000Z ERROR 1 --- [nio-8080-exec-1] c.e.shop.Coupons : unknown coupon ',
    logrus: 'time="2026-03-04T17:00:00Z" level=error msg="unknown coupon ',
    'an error of Node': 'Error: unknown coupon ',
  };
  const TYPED = {
    'an access line': 'x [a] "GET /health HTTP/1.1" 200 5',
    'a whole access line':
      '10.0.0.9 - - [04/Mar/2026:17:00:00 +0000] "GET /health HTTP/1.1" 200 5',
    'a line of the login proxy':
      'x - - [2026/03/04 17:00:00] a GET - "/health" HTTP/1.1 "" 200 1 0.1',
    'a sign-in': 'x - y [2026/03/04 17:00:00] [AuthSuccess] z',
    'a request': '"GET / HTTP/1.1"',
  };

  it.each(
    Object.entries(LOGGED).flatMap(([logger, start]) =>
      Object.entries(TYPED).map(([what, typed]) => [
        logger,
        what,
        start,
        typed,
      ]),
    ),
  )(
    'shows the error of an app, as in %s, that quotes %s',
    async (_logger, _what, start, typed) => {
      const lines = [lineAt(0, `${start}${typed}`)];
      const { problems, requests } = await sorted(lines);
      const [event] = await eventsOf(
        lines,
        createRedactor(settings),
        settings.app.proxyContainers,
      );

      expect(problems).toMatchObject([
        {
          kind: 'app_error',
          count: 1,
          text: expect.stringContaining('unknown coupon'),
        },
      ]);
      expect(requests).toEqual([]);
      expect(event.text).toContain(start);
    },
  );

  const REQUEST = '[04/Mar/2026:17:00:00 +0000] "GET /api/a HTTP/1.1" 500 12';
  it.each([
    ['nginx', `10.0.0.9 - jane ${REQUEST} "-" "curl/8"`],
    [
      'Apache with the name of the site',
      `shop.example.com:443 10.0.0.9 - jane ${REQUEST} "-" "curl/8"`,
    ],
    [
      'Apache with the name of the caller',
      `pc-7.example.com - jane ${REQUEST}`,
    ],
    ['an address of IPv6', `::ffff:10.0.0.9 - jane ${REQUEST} "-" "curl/8"`],
    ['a list of addresses', `10.0.0.9, 10.0.0.8 - jane ${REQUEST}`],
    ['a caller with no address', `- - jane ${REQUEST} "-" "curl/8"`],
    ['a Unix socket', `unix: - jane ${REQUEST} "-" "curl/8"`],
    ['a name with a space', `10.0.0.9 - jane doe ${REQUEST}`],
    [
      'the server of Flask',
      'INFO:werkzeug:10.0.0.9 - jane [04/Mar/2026 17:00:00] "GET /api/a HTTP/1.1" 500 -',
    ],
  ])('reads the access line of %s', async (_case, line) => {
    const { problems, requests } = await sorted([lineAt(0, line, WEB)]);

    expect(problems).toMatchObject([
      { kind: 'app_error', route: 'GET /api/a', status: 500 },
    ]);
    expect(requests).toHaveLength(1);
    expect(requests[0].text).toMatch(/^\[address\] - \[user\] \[04/);
    expect(requests[0].text).not.toMatch(/jane|doe/);
  });

  it.each([
    ['a name with a space', 'Jane Doe'],
    ['a name with a dash', 'Jane - Doe'],
    ['a request id with dashes', 'Jane Doe', { id: 'a - b - c' }],
    [
      'a request id that looks like the rest of the line',
      'Jane Doe',
      { id: 'x - - [2026/03/04 17:00:00] a GET - "/b" HTTP/1.1 "" 200 1 0.1' },
    ],
  ])(
    'counts the failed request of a person with %s, and does not show who',
    async (_case, user, rest: { id?: string } = {}) => {
      const { problems, requests } = await sorted([
        lineAt(
          0,
          accessLine({ path: '/api/a', status: 500, user, ...rest }),
          PROXY,
        ),
        lineAt(
          60,
          accessLine({ path: '/api/b', status: 403, user, ...rest }),
          PROXY,
        ),
      ]);

      expect(problems).toMatchObject([
        { kind: 'app_error', route: 'GET /api/a', status: 500 },
        { kind: 'refused_request', route: 'GET /api/b', status: 403 },
      ]);
      expect(requests.map(({ request }) => request?.signedIn)).toEqual([
        true,
        true,
      ]);
      expect(JSON.stringify(requests)).not.toMatch(/Jane|Doe/);
    },
  );

  it.each([
    [
      'a sign-in',
      '10.0.0.9 - id-1 - Jane Doe [2026/03/04 17:00:00] [AuthSuccess] Authenticated via OAuth2: Session{user:Jane Doe}',
    ],
    [
      'a line that was cut',
      accessLine({
        path: `/${'x'.repeat(64_000)}`,
        status: 200,
        user: 'Jane Doe',
      }).slice(0, 64_000),
    ],
    [
      'a request over a Unix socket',
      accessLine({ path: '/', status: 200, user: 'Jane Doe' }).replace(
        '10.0.0.9:40780',
        '',
      ),
    ],
  ])('shows no name with a space in %s', async (_case, line) => {
    const [event] = await eventsOf(
      [lineAt(0, line, PROXY)],
      createRedactor(settings),
      settings.app.proxyContainers,
    );

    expect(JSON.stringify(event)).not.toMatch(/Jane|Doe/);
  });

  it.each(['***', '[ip]', 'x.x.x.x', '5f4dcc3b5aa765d6'])(
    'reads the line of the login proxy when the collector writes %s for the address',
    async hidden => {
      const { problems, requests } = await sorted([
        lineAt(
          0,
          accessLine({
            method: 'POST',
            path: '/api/orders',
            status: 500,
            user: 'Jane Doe',
          }).replace('10.0.0.9:40780', hidden),
          PROXY,
        ),
      ]);

      expect(problems).toMatchObject([
        { kind: 'app_error', route: 'POST /api/orders', status: 500 },
      ]);
      expect(JSON.stringify(requests)).not.toMatch(/Jane|Doe/);
    },
  );

  it('tells a sign-in that was refused from a login that failed', async () => {
    const { problems } = await sorted([
      lineAt(
        0,
        '10.0.0.9:1 - id-1 - jane@example.com [2026/03/04 17:00:00] [AuthFailure] Invalid authentication via OAuth2',
        PROXY,
      ),
      lineAt(
        60,
        accessLine({ path: '/oauth2/callback?code=1', status: 500, user: '-' }),
        PROXY,
      ),
    ]);

    expect(problems.map(({ kind }) => kind)).toEqual([
      'sign_in_down',
      'sign_in',
    ]);
  });

  it('does not say that a piece was away when the app itself answered 503', async () => {
    const { problems } = await sorted([
      lineAt(
        0,
        accessLine({ path: '/api/report', status: 503, seconds: 0.03 }),
        PROXY,
      ),
    ]);

    expect(problems).toMatchObject([{ kind: 'app_error', status: 503 }]);
    expect(problems[0].resource).toBeUndefined();
  });

  describe('what a visitor writes in its log', () => {
    const CALLBACK =
      '[2026/03/04 17:00:00] [oauthproxy.go:900] Error while parsing OAuth2 callback: ';
    const real = lineAt(
      1,
      accessLine({ method: 'POST', path: '/api/orders', status: 502 }),
      PROXY,
    );
    const why = lineAt(0.999, upstream('connection refused'), PROXY);

    it.each([
      ['a failed start', 'SCHEMA_UPGRADE_FAILED'],
      ['an error of the app', pinoLine(50, 'the database is gone')],
      ['a stack', NODE_STACK],
      ['a person who left', 'context canceled'],
      ['a request', accessLine({ path: '/api/forged', status: 500 })],
      ['a secret', 'password=hunter2hunter2'],
      [
        'an address between quotes',
        '[2026/03/04 17:00:00] [redirect.go:55] Rejecting invalid redirect "x \\"context canceled": scheme missing',
      ],
      [
        'an access line with a strange time',
        accessLine({ path: '/', status: 500 }).replace(/[\d.]+$/, '1.2.3'),
      ],
    ])('makes no problem of %s', async (_case, typed) => {
      const texts = [`${CALLBACK}x`, ...typed.split('\n')];
      const events = await eventsOf(
        [...texts.map(text => lineAt(0.9, text, PROXY)), why, real],
        createRedactor(settings),
        settings.app.proxyContainers,
      );
      const { problems, requests } = await sortEvents(events, settings);

      expect(problems).toMatchObject([
        { kind: 'unreachable', count: 1, status: 502 },
        { kind: 'sign_in', count: 1, text: CALLBACK },
      ]);
      expect(requests).toHaveLength(1);
      expect(events.reduce((sum, { found }) => sum + found.leaks, 0)).toBe(0);
    });

    it('changes nothing in a line of the proxy that stands right next to it', async () => {
      const typed = (seconds: number) =>
        lineAt(seconds, 'context canceled', PROXY);

      const { problems } = await sorted([
        why,
        typed(0.9995),
        real,
        typed(1.001),
      ]);

      expect(problems).toMatchObject([
        { kind: 'unreachable', count: 1, status: 502 },
      ]);
    });

    it.each([
      ['the browser', { agent: '-----BEGIN PRIVATE KEY-----' }],
      ['the path', { path: '/-----BEGIN PRIVATE KEY-----' }],
    ])(
      'hides none of the next lines with a key in %s',
      async (_case, typed) => {
        const { problems } = await sorted([
          lineAt(
            0,
            accessLine({ path: '/', status: 404, user: '-', ...typed }),
            PROXY,
          ),
          why,
          real,
        ]);

        expect(problems).toMatchObject([{ kind: 'unreachable', count: 1 }]);
      },
    );
  });

  // Real lines of oauth2-proxy v7.15.6. The first request was
  // /oauth2/start?rd=x%0A[2026/12/29 12:00:00] [error_page.go:91] context canceled
  const STARTED = (said: string) =>
    [
      `[2026/12/29 14:55:33] [validator.go:63] Rejecting invalid redirect "x\\n${said}": not an absolute or relative URL`,
      '[2026/12/29 14:55:33] [director.go:85] Invalid redirect provided in rd querystring parameter: x',
      `10.0.0.9:45580 - 6f07549f-d43b-4db5-9a9f-c4b1adf7dac7 - - [2026/12/29 14:55:33] shop.example.com GET - "/oauth2/start?rd=x%0A${encodeURI(
        said,
      )}" HTTP/1.1 "curl/8" 302 282 0.001`,
      said,
    ].map((text, index) => lineAt(0.9 + index / 1e5, text, PROXY));

  it.each([
    ['[2026/12/29 12:00:00] [error_page.go:91] context canceled'],
    [
      '[2026/12/29 12:00:00] [http.go:75] Error proxying to upstream server: dial tcp: refused',
    ],
    ['[2026/12/29 12:00:00] [main.go:1] ERROR: the identity provider is gone'],
    [
      '10.0.0.9:1 - a - john@example.com [2026/12/29 12:00:00] [AuthSuccess] Authenticated via OAuth2',
    ],
  ])(
    'reads nothing in what a visitor wrote as the address to return to: %s',
    async said => {
      const { problems, requests, activity } = await sorted([
        ...STARTED(said),
        lineAt(
          1,
          accessLine({ method: 'POST', path: '/api/orders', status: 503 }),
          PROXY,
        ),
      ]);

      expect(problems).toMatchObject([
        { kind: 'app_error', status: 503, count: 1 },
      ]);
      expect(requests).toHaveLength(1);
      expect(activity.some(event => event.authentication)).toBe(false);
    },
  );

  it.each([
    [
      'a code that was used before',
      'sign_in',
      '[2026/12/29 15:02:22] [oauthproxy.go:956] Error redeeming code during OAuth2 callback: token exchange failed: oauth2: "invalid_grant" "Code not valid"',
    ],
    [
      'an address that somebody made up',
      'sign_in',
      '[2026/12/29 14:55:36] [oauthproxy.go:931] Error while parsing OAuth2 state: invalid length',
    ],
    [
      'an identity provider that does not answer',
      'sign_in_down',
      '[2026/12/29 15:02:31] [oauthproxy.go:956] Error redeeming code during OAuth2 callback: token exchange failed: Post "http://login.example.com/token": dial tcp: lookup login.example.com on 10.0.0.2:53: no such host',
    ],
  ])('reads %s as %s', async (_case, kind, reason) => {
    const path = '/oauth2/callback?code=stale-code&state=sN8LkszmTkVFL';
    const { problems } = await sorted([
      lineAt(0, accessLine({ path, status: 500, user: '-' }), PROXY),
      lineAt(0.001, reason, PROXY),
    ]);

    expect(problems).toMatchObject([{ kind, count: 1 }]);
  });

  // The lines of validator.go and stored_session.go of oauth2-proxy v7.15.6.
  // It quotes the address with Go's %q, so a line break in it starts no line.
  it.each([
    [
      '[validator.go:63] Rejecting invalid redirect "x\\n[2026/12/29 12:00:00] call me": not an absolute or relative URL',
      '[validator.go:63] Rejecting invalid redirect ',
    ],
    [
      '[validator.go:60] Rejecting invalid redirect "https://call.example.org/me": domain / port not in whitelist',
      '[validator.go:60] Rejecting invalid redirect ',
    ],
    [
      '[stored_session.go:217] Refreshing session - User: call-me; SessionAge: 1h0m0s',
      '[stored_session.go:217] Refreshing session - User: ',
    ],
    [
      '[stored_session.go:268] Session not refreshed - User: call-me; no refresh token available or provider returned false',
      '[stored_session.go:268] Session not refreshed - User: ',
    ],
    [
      '[stored_session.go:224] Fatal refresh error detected (session revoked or invalid), clearing session for user: call-me',
      '[stored_session.go:224] Fatal refresh error detected (session revoked or invalid), clearing session for user: ',
    ],
  ])(
    'shows neither what a visitor sent nor who signed in: %s',
    async (said, shown) => {
      const at = '[2026/12/29 14:55:33] ';
      const [event] = await eventsOf(
        [lineAt(0, `${at}${said}`, PROXY)],
        createRedactor(settings),
        settings.app.proxyContainers,
      );

      expect(event.text).toBe(`${at}${shown}`);
      expect(shortText(event)).not.toMatch(/call/);
    },
  );

  it('loses no line that follows the refusal of an address', async () => {
    const { problems } = await sorted([
      lineAt(
        0,
        '[2026/03/04 17:00:00] [validator.go:63] Rejecting invalid redirect "x": not an absolute or relative URL',
        PROXY,
      ),
      lineAt(
        0.001,
        accessLine({ method: 'POST', path: '/api/orders', status: 500 }),
        PROXY,
      ),
    ]);

    expect(problems).toMatchObject([{ route: 'POST /api/orders', count: 1 }]);
  });

  it.each([
    [
      'oauth2-proxy',
      accessLine({ path: '/api/orders', status: 200, user: 'jane-1234' }),
      PROXY,
    ],
    [
      'oauth2-proxy, for a line that was cut',
      accessLine({
        path: `/${'x'.repeat(64_000)}`,
        status: 200,
        user: 'jane-1234',
      }).slice(0, 64_000),
      PROXY,
    ],
    ['nginx', common(200, 'jane-1234'), WEB],
    ['nginx, for no request', common(400, 'jane-1234', 'x'), WEB],
  ])(
    'shows that somebody signed in, and not who: %s',
    async (_case, line, from) => {
      const read = async (text: string) => {
        const [event] = await eventsOf(
          [lineAt(0, text, from)],
          createRedactor(settings),
          settings.app.proxyContainers,
        );
        return event;
      };
      const [signedIn, visitor] = await Promise.all(
        [line, line.replace('jane-1234', '-')].map(read),
      );

      expect(signedIn.text).not.toContain('jane');
      expect(signedIn.text).toContain('[address] - [user] ');
      expect(visitor.text).toBe(signedIn.text.replace('[user]', '-'));
    },
  );

  it('says that a person signed in, and not who', async () => {
    const { activity } = await sorted([
      lineAt(
        0,
        '10.0.0.9:1 - id-1 - jane@example.com [2026/03/04 17:00:00] [AuthSuccess] Authenticated via OAuth2: Session{email:jane@example.com user:1234 PreferredUsername:jane.doe}',
        PROXY,
      ),
    ]);

    expect(activity.map(shortText)).toEqual(['signed in']);
  });

  it('knows the health checks and the sign-in by the paths of the configuration', async () => {
    const lines = [
      lineAt(0, accessLine({ path: '/status', status: 503 }), PROXY),
      lineAt(60, accessLine({ path: '/auth/callback', status: 500 }), PROXY),
    ];

    const unset = await sorted(lines);
    const configured = await sorted(
      lines,
      settingsWith({
        healthPaths: ['/status'],
        app: {
          location: 'https://example.com/{app}/',
          labels: { namespace: '{app}' },
          signInPath: '/auth/',
        },
      }),
    );

    expect(unset.problems.map(({ kind }) => kind)).toEqual([
      'app_error',
      'app_error',
    ]);
    expect(configured.problems.map(({ kind }) => kind)).toEqual([
      'unreachable',
      'sign_in_down',
    ]);
    expect(configured.requests).toHaveLength(1);
  });

  it('never counts a health check as use of the app', async () => {
    const check = (status: number) =>
      pinoLine(30, 'request completed', {
        req: { method: 'GET', url: '/ready' },
        res: { statusCode: status },
      });
    const { problems, requests, activity } = await sorted([
      lineAt(0, check(503)),
      lineAt(60, check(200)),
    ]);

    expect(requests).toEqual([]);
    expect(activity).toEqual([]);
    expect(problems).toMatchObject([
      { kind: 'unhealthy', status: 503, route: 'GET /ready' },
    ]);
  });

  it('says once that the app answered its health check with a failure, also when a proxy wrote it too', async () => {
    const { problems } = await sorted([
      lineAt(
        0,
        pinoLine(30, 'request errored', {
          req: { method: 'GET', url: '/ready' },
          res: { statusCode: 503 },
          err: { type: 'Error', message: 'failed with status code 503' },
        }),
      ),
      lineAt(0.002, accessLine({ path: '/ready', status: 503 }), PROXY),
      lineAt(60, accessLine({ path: '/ready', status: 503 }), PROXY),
    ]);

    expect(problems).toMatchObject([
      { kind: 'unhealthy', count: 1, resource: 'shop-back' },
      { kind: 'unreachable', count: 1 },
    ]);
  });

  it.each([
    [
      'the app',
      (status: number) =>
        lineAt(
          0,
          pinoLine(30, 'request completed', {
            req: { method: 'GET', url: '/healthz' },
            res: { statusCode: status },
          }),
        ),
    ],
    [
      'a web server',
      (status: number) =>
        lineAt(
          0,
          `10.0.0.9 - - [04/Mar/2026:17:00:00 +0000] "GET /healthz HTTP/1.1" ${status} 5 "-" "kube-probe/1.33"`,
          WEB,
        ),
    ],
  ])(
    'shows a health check that %s refused, and not as use of the app',
    async (_case, check) => {
      for (const status of [401, 404]) {
        const { problems, requests } = await sorted([
          check(status),
          check(200),
        ]);

        expect(problems).toMatchObject([
          { kind: 'refused_request', route: 'GET /healthz', status, count: 1 },
        ]);
        expect(requests).toEqual([]);
      }
    },
  );

  it('takes for a visitor who calls the path of a health check without sign-in', async () => {
    const { problems, visitors } = await sorted([
      lineAt(
        0,
        accessLine({ path: '/metrics', status: 403, user: '-' }),
        PROXY,
      ),
    ]);

    expect(problems).toEqual([]);
    expect(visitors).toBe(1);
  });
});

describe('shortStack', () => {
  it('keeps the first frames when none is known to be of the app', () => {
    const stack = [
      'Error: x',
      ...Array.from(
        { length: 10 },
        (_, i) => `    at f${i} (node:internal/a:${i})`,
      ),
    ].join('\n');

    expect(shortStack(stack, [])).toContain('... 4 library frames');
  });
});

describe('summarize', () => {
  it('puts what was saved first and counts a request once', async () => {
    const lines = [
      ...Array.from({ length: 40 }, (_, i) =>
        lineAt(
          i,
          accessLine({ path: `/api/tasks/${i}?q=1`, status: 200 }),
          PROXY,
        ),
      ),
      lineAt(
        50,
        accessLine({
          method: 'POST',
          path: '/api/orders',
          status: 201,
          seconds: 4,
        }),
        PROXY,
      ),
      lineAt(
        50,
        pinoLine(30, 'request completed', {
          req: { method: 'POST', url: '/api/orders' },
          res: { statusCode: 201 },
          responseTime: 3900,
        }),
      ),
    ];

    expect(summarize(await sorted(lines), 0, 3)).toMatchObject({
      total: 41,
      slow: 1,
      routes: [
        { route: 'POST /api/orders', count: 1, slowestSeconds: 4 },
        { route: 'GET /api/tasks/:id', count: 40 },
      ],
    });
  });

  it('does not let a request that the person left look like a failure', async () => {
    const lines = [
      lineAt(
        0,
        '[2026/03/04 17:00:00] [error_page.go:91] Error proxying to upstream server: context canceled',
        PROXY,
      ),
      lineAt(0, accessLine({ path: '/api/tasks', status: 502 }), PROXY),
      lineAt(60, accessLine({ path: '/api/tasks', status: 502 }), PROXY),
    ];

    const { routes } = summarize(await sorted(lines), 0, 3);

    expect(routes.map(route => route.leftBeforeAnswer)).toStrictEqual([
      undefined,
      true,
    ]);
  });
});
