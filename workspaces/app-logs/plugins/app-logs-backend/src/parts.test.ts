import { ConfigReader } from '@backstage/config';
import { readAppLogsConfig } from './config';
import { coverageOf, type Runs } from './coverage';
import { eventsOf, shortText } from './events';
import {
  accessLine,
  fromLoki,
  lineAt,
  NODE_STACK,
  NOW,
  PROXY,
  settingsWith,
} from './fixtures';
import { problemPatterns, sortEvents } from './problems';
import { createRedactor, nothingFound } from './redact';
import { type ContainerRules, statusOf } from './state';
import { offPeriods, windowOf } from './window';

const HOUR = 3600_000;

describe('windowOf', () => {
  const settings = { retentionHours: 72, timeZone: 'America/New_York' };

  it('is the last 24 hours by default', () => {
    expect(windowOf({}, settings, NOW)).toEqual({
      from: NOW - 24 * HOUR,
      to: NOW,
      cut: false,
    });
  });

  it('reads a time without an offset in the configured zone', () => {
    const { from, to } = windowOf(
      { since: '2026-03-03T15:00', until: '2026-03-03T16:00' },
      settings,
      NOW,
    );

    expect(new Date(from).toISOString()).toBe('2026-03-03T20:00:00.000Z');
    expect(to - from).toBe(HOUR);
  });

  it('stops at the oldest logs that are kept, and says so', () => {
    expect(windowOf({ since: '30d' }, settings, NOW)).toMatchObject({
      from: NOW - 72 * HOUR,
      cut: true,
    });
  });

  it('cuts nothing when nobody configured for how long the logs are kept', () => {
    const { timeZone } = settings;

    expect(windowOf({ since: '30d' }, { timeZone }, NOW)).toEqual({
      from: NOW - 720 * HOUR,
      to: NOW,
      cut: false,
    });
    expect(() => windowOf({ since: '31d' }, { timeZone }, NOW)).toThrow(
      /at most 30 days at a time/,
    );
  });

  it.each([
    [{ since: 'yesterday' }, /duration such as 30m/],
    [{ since: '2027-01-01T00:00' }, /since must be before until/],
    [{ since: '2026-01-01', until: '2026-01-02' }, /this period is older/],
  ])('refuses %p with what to do', (input, message) => {
    expect(() => windowOf(input, settings, NOW)).toThrow(message);
  });
});

describe('offPeriods', () => {
  const schedule = {
    days: ['mon', 'tue', 'wed', 'thu', 'fri'] as const,
    from: '07:00',
    to: '19:00',
  };

  it('covers the nights and the weekend', () => {
    const off = offPeriods({ ...schedule, days: [...schedule.days] }, 'UTC', {
      from: Date.parse('2026-03-06T18:00:00Z'),
      to: Date.parse('2026-03-09T09:00:00Z'),
    });

    expect(off).toEqual([
      {
        from: Date.parse('2026-03-06T19:00:00Z'),
        to: Date.parse('2026-03-09T07:00:00Z'),
      },
    ]);
  });
});

describe('createRedactor', () => {
  const redactor = createRedactor(
    settingsWith({ redact: [{ name: 'document', pattern: '\\d{3}-\\d{4}' }] }),
  );
  const cleaned = (raw: string) => {
    const found = nothingFound();
    return { text: redactor.text(raw, found), found };
  };
  const jwt = [
    'eyJhbGciOiJIUzI1NiJ9',
    'eyJzdWIiOiIxMjM0NTY3ODkwIn0',
    'c2lnbmF0dXJl',
  ].join('.');
  const word = 'hunter22';

  it.each([
    ['a token', `token is ${jwt} here`, jwt],
    ['a bearer', 'authorization: Bearer abcdefgh12345678', 'abcdefgh12345678'],
    ['a password in a URL', `postgres://shop:${word}@db/shop`, word],
    ['a password with an at sign', `postgres://shop:a@${word}@db/shop`, word],
    ['a password in JSON', `{"password":"${word}","a":1}`, word],
    [
      'a password in escaped JSON',
      `{"body":"{\\"password\\":\\"${word}\\"}"}`,
      word,
    ],
    ['a sign-in code', 'GET /oauth2/callback?code=abc123&state=x', 'abc123'],
    ['a password in text', `PASSWORD=${word}`, word],
    ['a password with a prefix', `DB_PASSWORD=${word} PORT=1`, word],
    ['a password with spaces', `password: "open the ${word} door"`, word],
    ['a cookie', `Cookie: theme=dark; session=${word}`, word],
    [
      'a private key',
      '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----',
      'abc',
    ],
    [
      'a signed address',
      'https://files.example.com/a?X-Amz-Signature=abc123def',
      'abc123def',
    ],
    ['a password that is a number', 'PASSWORD=403', '403'],
    ['a password that is a common word', 'PASSWORD=valid', 'valid'],
    ['a quoted password of one word', '{"password":"valid"}', 'valid'],
    [
      'a repeated password',
      `{"password_confirmation":"${word}","passwordConfirm":"${word}"}`,
      word,
    ],
    ['passwords in a list of names', `{"passwords":"${word}"}`, word],
    ['a password with an ending', `DB_PASSWORD_PROD=${word}`, word],
    [
      'a secret with a long name',
      `spring.security.oauth2.client.registration.login.client-secret=${word}`,
      word,
    ],
    ['a password after an arrow', `{"password"=>"${word}"}`, word],
    [
      'the whole of a long token',
      `{ SessionToken: '${'Ab1'.repeat(3_000)}${word}' }`,
      word,
    ],
    [
      'a password with a slash in a URL',
      `postgres://shop:pa/${word}@db:5432/shop`,
      word,
    ],
    [
      'a password with a hash in a URL',
      `postgres://shop:pa#${word}@db.example.com/shop`,
      word,
    ],
    ['an encryption key', `ENCRYPTION_KEY=${word}`, word],
    ['a signing key', `JWT_SIGNING_KEY=${word}`, word],
    ['a session of PHP', `PHPSESSID=${word}`, word],
    [
      'a password in XML',
      `<wsse:Password Type="text">${word}</wsse:Password>`,
      word,
    ],
  ])('hides %s', (_case, line, secret) => {
    const { text, found } = cleaned(line);

    expect(text).not.toContain(secret);
    expect(found.secrets).toBeGreaterThan(0);
  });

  it.each([
    ['DB_PASSWORD=aB3,xK9&dE9;zz7 PORT=1', 'DB_PASSWORD=[secret] PORT=1'],
    ['DB_PASSWORD=&7fKq2LmN9', 'DB_PASSWORD=[secret]'],
    ['password={kq82LmN9', 'password=[secret]'],
    ['password=[kq82LmN9 a', 'password=[secret] a'],
    ['password=,;kq82LmN9', 'password=[secret]'],
    ['password=}&kq82LmN9', 'password=[secret]'],
    [`password=kq8"2L'm\\N9 a`, 'password=[secret] a'],
    ['password=kq82&code=LmN9', 'password=[secret]'],
    ['password=kq82&sk-abcdefghijklmnop1234', 'password=[secret]'],
    ['password: {kq82LmN9', 'password: [secret]'],
    ['password: aB3,xK9&dE9 a', 'password: [secret] a'],
    ['password: kq82LmN9\nnext line', 'password: [secret]\nnext line'],
    [
      'could not read secret: ENOENT: no such file',
      'could not read secret: [secret] no such file',
    ],
    ['token:true,password:kq82LmN9', 'token:true,password:[secret]'],
    ['password=****,token=kq82LmN9', 'password=****,token=[secret]'],
    // The README says that the rest of these shows.
    ['password=kq82 LmN9', 'password=[secret] LmN9'],
    ['password: kq82 LmN9', 'password: [secret] LmN9'],
    ['password:>kq82LmN9', 'password:[secret]'],
  ])('hides the whole value that has no quotes: %s', (line, shown) => {
    const { text, found } = cleaned(line);

    expect(text).toBe(shown);
    expect(found.secrets).toBeGreaterThan(0);
  });

  it.each(['aB3xK9mP2,xK9;zz7', 'aB3,xK9mP2', 'dXNlcjpwYXNz'])(
    'hides the whole credential of an authorization: %s',
    credential => {
      const forms = (value: string) => [
        `Authorization: ${value} a`,
        `authorization=${value} a`,
        `"Authorization" => ${value} a`,
        `Authorization: "${value}" a`,
        `Authorization: \`${value}\` a`,
        `map[Authorization:[${value}] a]`,
        `{"authorization":"${value}","x":1} a`,
        `{"authorization": ["${value}"]} a`,
        `{\\"authorization\\":\\"${value}\\",\\"x\\":1} a`,
      ];
      for (const line of [
        ...forms(`Bearer ${credential}`),
        ...forms(`Token ${credential}`),
        ...forms(credential),
      ]) {
        const { text, found } = cleaned(line);

        for (const part of credential.split(/[,;]/).filter(Boolean)) {
          expect(text).not.toContain(part);
        }
        expect(text).toContain('[secret]');
        expect(found.secrets).toBe(1);
      }
    },
  );

  it.each([
    '500: {"authorization":false,"error":"ECONNREFUSED","code":"57P01"}',
    '500: {"authorization":null,"error":"ECONNREFUSED"}',
    '500: {"authorization":{"allowed":false},"error":"ECONNREFUSED"}',
    'authorization="denied: missing role billing-admin on project prod"',
    'authorization: ***,user=x',
    'user=x authorization=,status=401',
  ])('keeps a message about an authorization: %s', line => {
    expect(cleaned(line)).toEqual({ text: line, found: nothingFound() });
  });

  it('takes little time in what stands after a hidden authorization', () => {
    const start = performance.now();
    cleaned(`Authorization: [secret]${')'.repeat(63_000)}a`);

    expect(performance.now() - start).toBeLessThan(1_000);
  });

  it('keeps what stands after an authorization', () => {
    expect(cleaned('authorization=false,error=refused').text).toBe(
      'authorization=[secret],error=refused',
    );
    expect(cleaned('authorization=aB3xK9, status=401').text).toBe(
      'authorization=[secret] status=401',
    );
    expect(cleaned('{"authorization":"Basic aB3\\"xK9","a":1}').text).toBe(
      '{"authorization":"[secret]","a":1}',
    );
  });

  it.each([
    'User{name=x, password=}',
    'User{password=, name=x}',
    'password=****,user=x',
    '{ credentials: {',
    '{ password: [ "is required" ] }',
    'password: ["is required"], city: x',
  ])('hides nothing where there is no value to hide: %s', line => {
    expect(cleaned(line)).toEqual({ text: line, found: nothingFound() });
  });

  it('calls no leak a message that stands after an equals sign', () => {
    const { text, found } = cleaned('password=required,field=age next');

    expect(text).toBe('password=[secret] next');
    expect(found).toEqual({ personal: 0, secrets: 1, leaks: 0 });
  });

  it('hides e-mail addresses, encoded ones too, and what the platform names', () => {
    const { text, found } = cleaned(
      'jane@example.com jane%40example.com jane%2540example.com 123-4567',
    );

    expect(text).toBe('[email] [email] [email] [document]');
    expect(found).toEqual({ personal: 4, secrets: 0, leaks: 0 });
  });

  it('hides an e-mail address with something after it, and no version of a package', () => {
    expect(
      cleaned('user:jane@example.com-42 jane@example.com.1 jane@example.com_a')
        .text,
    ).toBe('user:[email]-42 [email].1 [email]_a');
    expect(cleaned('at /app/node_modules/lodash.merge@4.6.2/a.js').text).toBe(
      'at /app/node_modules/lodash.merge@4.6.2/a.js',
    );
  });

  it.each([
    'Session{token:true refresh_token:true} page=2 monkey=banana',
    'password: is required',
    'Invalid token: expired',
    'token: "must have 8 characters"',
    'Basic authentication is off',
    'renew token: 401 Unauthorized',
    'http://shop.example.com:8080/people?name=a@b',
  ])('leaves a line that only talks about secrets as it is: %s', line => {
    expect(cleaned(line)).toEqual({ text: line, found: nothingFound() });
  });

  it.each([
    'connecting with password=**** to the database',
    'calling the partner with token=REDACTED',
    'password=<redacted>',
    "{ password: '[Redacted]' }",
    'password=required',
  ])('does not call a leak what the app already hid: %s', line => {
    expect(cleaned(line).found.leaks).toBe(0);
  });

  it('does not call a leak the field of a secret that the app already hid', () => {
    const found = nothingFound();
    redactor.value(
      { user: { password: '[Redacted]' }, apiKey: '***', token: '<hidden>' },
      found,
    );

    expect(found.leaks).toBe(0);
  });

  it('hides the names of secrets with an ending, and counts no tokens as one', () => {
    expect(
      redactor.value(
        { secrets: { db: word }, password_old: word, maxTokens: 12 },
        nothingFound(),
      ),
    ).toEqual({
      secrets: { db: '[secret]' },
      password_old: '[secret]',
      maxTokens: 12,
    });
  });

  it('hides a password that reads like a sentence', () => {
    const password = `${word} is good`;

    expect(cleaned(`{"password":"${password}"}`).text).not.toContain(word);
  });

  it('hides a value whose name stands next to it', () => {
    const clean = redactor.value(
      {
        rawHeaders: ['Host', 'shop.example.com', 'Cookie', `sid=${word}`],
        fields: [
          { key: 'password', value: word },
          { key: 'city', value: 'Rio' },
        ],
      },
      nothingFound(),
    );

    expect(JSON.stringify(clean)).not.toContain(word);
    expect(clean).toMatchObject({
      rawHeaders: ['Host', 'shop.example.com', 'Cookie', '[secret]'],
      fields: [{ key: 'password' }, { key: 'city', value: 'Rio' }],
    });
  });

  it('hides a number that the platform names, and leaves the others as numbers', () => {
    const found = nothingFound();
    const other = createRedactor(
      settingsWith({
        redact: [{ name: 'document', pattern: '\\b\\d{11}\\b' }],
      }),
    );

    expect(
      other.value({ document: 12345678909, items: [1, 12345678909] }, found),
    ).toEqual({ document: '[document]', items: [1, '[document]'] });
    expect(found).toEqual({ personal: 2, secrets: 0, leaks: 0 });
  });

  it('hides a word or a number in the field of a secret, and shows a sentence about it', () => {
    const found = nothingFound();

    expect(
      redactor.value(
        { password: 'valid', token: 403, pwd: 'must have 8 characters' },
        found,
      ),
    ).toEqual({
      password: '[secret]',
      token: '[secret]',
      pwd: 'must have 8 characters',
    });
    // They may be a message or a count, so nobody is told to change a password.
    expect(found).toEqual({ personal: 0, secrets: 2, leaks: 0 });
  });

  it('does not call a count of tokens or the place in a list a leak', () => {
    const found = nothingFound();
    redactor.value({ promptToken: 812 }, found);
    redactor.text('GET /items?pageToken=CAUQ1A', found);

    expect(found.leaks).toBe(0);
  });

  it('knows the names and the words that the configuration adds', () => {
    const plain = nothingFound();
    const found = nothingFound();
    const other = createRedactor(
      settingsWith({
        secretNames: ['contraseña', 'clave'],
        messageWords: ['requerida', 'es'],
      }),
    );
    const line = `{"contraseña":"${word}"} CLAVE=${word}`;

    expect(redactor.text(line, plain)).toBe(line);
    expect(other.text(line, found)).toBe(
      '{"contraseña":"[secret]"} CLAVE=[secret]',
    );
    expect(other.value({ clave: word }, found)).toEqual({ clave: '[secret]' });
    expect(other.value({ clave: 'Es requerida' }, found)).toEqual({
      clave: 'Es requerida',
    });
  });

  it('removes escape codes and characters that a person cannot see', () => {
    expect(
      cleaned('\u001b[31mred\u001b[0m a\u200bb \u{e0041}').text.trimEnd(),
    ).toBe('red a b');
  });

  it('reads the name of a field to know what it holds', () => {
    const clean = redactor.value(
      {
        user: { DB_PASSWORD: word, tokenType: 'Bearer', maxTokens: 12 },
        headers: {
          'set-cookie': [`a=${word}`],
          'x-forwarded-for': '10.0.0.9',
          'X-Real-Ip': ['10.0.0.9'],
        },
        note: 'a\u200bb jane@example.com',
      },
      nothingFound(),
    );

    expect(clean).toEqual({
      user: { DB_PASSWORD: '[secret]', tokenType: 'Bearer', maxTokens: 12 },
      headers: {
        'set-cookie': ['[secret]'],
        'x-forwarded-for': '[address]',
        'X-Real-Ip': '[address]',
      },
      note: 'a b [email]',
    });
  });

  it('counts a value that it hides in the name of a field, each time', () => {
    const found = nothingFound();
    const raw = { 'jane@example.com': 1 };

    expect(redactor.value(raw, found)).toEqual({ '[email]': 1 });
    redactor.value(raw, found);
    expect(found.personal).toBe(2);
  });
});

describe('coverageOf', () => {
  const step = 600;
  const from = NOW - 6 * HOUR;
  const runs = (since?: number, publishedAt?: number): Runs => ({
    runningSince: new Map(since === undefined ? [] : [['front', since]]),
    publishedAt: new Map(
      publishedAt === undefined ? [] : [['front', publishedAt]],
    ),
  });
  const pieces = ['front'];
  const series = (count: (index: number) => number, piece = 'front') => ({
    piece,
    points: Array.from({ length: 36 }, (_, index) => ({
      time: from + (index + 1) * step * 1000,
      count: count(index),
    })),
  });

  it('sees one gap although stray lines fall in it, and says the logs were lost', () => {
    const { withoutRhythm, silences } = coverageOf({
      pieces,
      series: [
        series(index => (index >= 12 && index < 21 ? index % 4 : 100)),
        series(index => (index >= 12 && index < 21 ? 0 : 60)),
      ],
      seen: [],
      stepSeconds: step,
      off: [],
      runs: runs(from),
    });

    expect(withoutRhythm).toEqual([]);
    expect(silences).toEqual([
      {
        from: from + 2 * HOUR,
        to: from + 3.5 * HOUR,
        reason: 'collection_gap',
      },
    ]);
  });

  it('sees no silence in one short step, nor in one container when the other writes', () => {
    const { silences } = coverageOf({
      pieces,
      series: [
        series(index => (index === 20 ? 0 : 100)),
        series(index => (index >= 12 && index < 24 ? 0 : 60)),
      ],
      seen: [],
      stepSeconds: step,
      off: [],
      runs: runs(from),
    });
    const alone = coverageOf({
      pieces,
      series: [series(index => (index === 20 ? 0 : 100))],
      seen: [],
      stepSeconds: step,
      off: [],
      runs: runs(from),
    });

    expect(silences).toEqual([]);
    expect(alone.silences).toEqual([]);
  });

  it('sees no lost logs where fewer copies run', () => {
    const { silences } = coverageOf({
      pieces,
      series: [series(index => (index < 24 ? 144 : 24))],
      seen: [],
      stepSeconds: step,
      off: [],
      runs: runs(from),
    });

    expect(silences).toEqual([]);
  });

  it('counts the app as published from its first piece on', () => {
    const { silences } = coverageOf({
      pieces: ['back', 'front'],
      series: [
        series(index => (index < 18 ? 0 : 100)),
        series(index => (index < 18 ? 0 : 100), 'back'),
      ],
      seen: [],
      stepSeconds: step,
      off: [],
      runs: {
        runningSince: new Map(),
        publishedAt: new Map([
          ['front', from + 2 * HOUR],
          ['back', from + 3 * HOUR],
        ]),
      },
    });

    expect(silences).toEqual([
      { from, to: from + 2 * HOUR, reason: 'not_published_yet' },
      { from: from + 2 * HOUR, to: from + 3 * HOUR, reason: 'unknown' },
    ]);
  });

  it('says that it does not know when the pod started after the gap', () => {
    const { silences } = coverageOf({
      pieces,
      series: [series(index => (index < 6 ? 0 : 100))],
      seen: [],
      stepSeconds: step,
      off: [],
      runs: runs(from + HOUR),
    });

    expect(silences).toMatchObject([{ reason: 'unknown' }]);
  });

  it('explains the night by the schedule', () => {
    const { silences } = coverageOf({
      pieces,
      series: [series(index => (index < 12 ? 0 : 100))],
      seen: [],
      stepSeconds: step,
      off: [{ from, to: from + 2 * HOUR }],
      runs: runs(),
    });

    expect(silences).toEqual([
      { from, to: from + 2 * HOUR, reason: 'off_by_schedule' },
    ]);
  });

  it('does not guess when no container writes on a rhythm', () => {
    expect(
      coverageOf({
        pieces,
        series: [series(index => (index === 3 ? 2 : 0))],
        seen: [],
        stepSeconds: step,
        off: [],
        runs: runs(),
      }),
    ).toEqual({ silences: [], withoutRhythm: ['front'] });
  });

  it('knows that the app did not exist before it was published', () => {
    const { silences } = coverageOf({
      pieces,
      series: [series(index => (index < 12 ? 0 : 100))],
      seen: [],
      stepSeconds: step,
      off: [],
      runs: runs(from + 2 * HOUR, from + 2 * HOUR),
    });

    expect(silences).toEqual([
      { from, to: from + 2 * HOUR, reason: 'not_published_yet' },
    ]);
  });

  it('sees no silence where the health checks did not pass', () => {
    const { silences } = coverageOf({
      pieces,
      series: [series(index => (index < 12 ? 0 : 100))],
      seen: Array.from({ length: 12 }, (_, index) => ({
        piece: 'front',
        time: from + index * step * 1000 + 5_000,
      })),
      stepSeconds: step,
      off: [],
      runs: runs(from),
    });

    expect(silences).toEqual([]);
  });

  it('names the piece whose logs were lost while the other went on writing', () => {
    const { silences } = coverageOf({
      pieces: ['back', 'front'],
      series: [
        series(() => 100),
        series(index => (index >= 12 && index < 24 ? 0 : 60), 'back'),
      ],
      seen: [],
      stepSeconds: step,
      off: [],
      runs: runs(),
    });

    expect(silences).toMatchObject([
      { from: from + 2 * HOUR, to: from + 4 * HOUR, piece: 'back' },
    ]);
  });
});

describe('coverageOf an app with a piece that writes no steady lines', () => {
  it('names the piece in each silence, and the one that it cannot judge', () => {
    const step = 600;
    const from = NOW - 6 * HOUR;
    const { silences, withoutRhythm } = coverageOf({
      pieces: ['back', 'front'],
      series: [
        {
          piece: 'front',
          points: Array.from({ length: 36 }, (_, index) => ({
            time: from + (index + 1) * step * 1000,
            count: index >= 12 && index < 24 ? 0 : 60,
          })),
        },
      ],
      seen: [],
      stepSeconds: step,
      off: [],
      runs: { runningSince: new Map(), publishedAt: new Map() },
    });

    expect(silences).toMatchObject([
      { from: from + 2 * HOUR, to: from + 4 * HOUR, piece: 'front' },
    ]);
    expect(withoutRhythm).toEqual(['back']);
  });
});

describe('statusOf', () => {
  const namespace = 'shop';
  const owner = (uid: string) => ({ ownerReferences: [{ uid }] });
  const revision = (value: string) => ({
    annotations: { 'deployment.kubernetes.io/revision': value },
  });
  const deployment = (replicas: number) => ({
    metadata: { name: 'shop-back', namespace, uid: 'd', ...revision('2') },
    spec: {
      replicas,
      template: {
        spec: {
          containers: [
            { name: 'proxy', image: 'example/proxy:v7@sha256:abc' },
            {
              name: 'app',
              image: 'registry.example.com:5000/shop/back:1f2e3d',
            },
          ],
        },
      },
    },
  });
  const replicasets = ['1', '2'].map(value => ({
    metadata: {
      namespace,
      uid: `r${value}`,
      creationTimestamp: `2026-03-0${value}T10:00:00Z`,
      ...revision(value),
      ...owner('d'),
    },
  }));
  const pod = (set: string, container: object) => ({
    metadata: { namespace, uid: `p${set}`, ...owner(set) },
    status: {
      startTime: '2026-03-02T10:01:00Z',
      containerStatuses: [container],
    },
  });
  const ready = {
    ready: true,
    restartCount: 0,
    state: { running: { startedAt: '2026-03-02T10:02:00Z' } },
  };
  const status = (
    objects: Parameters<typeof statusOf>[1],
    inNamespace = namespace,
    rules: ContainerRules = { proxyContainers: ['proxy'] },
  ) => statusOf('back', objects, inNamespace, rules, NOW);

  it.each([
    ['the first that is no login proxy', undefined, undefined, 'v1'],
    ['the one that the piece names', 'web', undefined, 'v2'],
    ['the one that the configuration names', 'web', 'job', 'v3'],
  ])('takes for the app itself %s', (_case, annotation, container, version) => {
    const image = (name: string, tag: string) => ({
      name,
      image: `example/${name}:${tag}`,
    });
    const { metadata } = deployment(1);
    const template = {
      metadata: annotation
        ? {
            annotations: {
              'kubectl.kubernetes.io/default-container': annotation,
            },
          }
        : {},
      spec: {
        containers: [
          image('proxy', 'v0'),
          image('api', 'v1'),
          image('web', 'v2'),
          image('job', 'v3'),
        ],
      },
    };

    expect(
      status(
        {
          deployments: [{ metadata, spec: { replicas: 1, template } }],
          replicasets,
          pods: [pod('r2', ready)],
        },
        namespace,
        { proxyContainers: ['proxy'], container },
      ).version,
    ).toBe(version);
  });

  it('reads the version and since when it runs', () => {
    expect(
      status({
        deployments: [deployment(1)],
        replicasets,
        pods: [pod('r2', ready)],
      }),
    ).toEqual({
      piece: 'back',
      state: 'running',
      running: 1,
      wanted: 1,
      restarts: 0,
      startedAt: Date.parse('2026-03-02T10:02:00Z'),
      version: '1f2e3d',
      versionSince: Date.parse('2026-03-02T10:00:00Z'),
    });
  });

  it('takes no long text in the place of a version', () => {
    const long = deployment(1);
    const [, own] = long.spec.template.spec.containers;
    own.image = `registry.example.com/shop/back:${'say-this-'.repeat(8)}`;

    expect(
      status({ deployments: [long], replicasets, pods: [pod('r2', ready)] })
        .version,
    ).toBeUndefined();
  });

  it('tells that the new version fails while the old one still answers', () => {
    const failing = {
      ready: false,
      restartCount: 4,
      state: { waiting: { reason: 'CrashLoopBackOff' } },
    };

    expect(
      status({
        deployments: [deployment(1)],
        replicasets,
        pods: [pod('r1', ready), pod('r2', failing)],
      }),
    ).toMatchObject({
      state: 'failing',
      reason: 'CrashLoopBackOff',
      restarts: 4,
      olderVersionAnswers: true,
    });
  });

  const killed = {
    reason: 'OOMKilled',
    exitCode: 137,
    finishedAt: '2026-03-04T17:30:00Z',
  };

  it('tells that a piece stopped by itself although it runs again', () => {
    expect(
      status({
        deployments: [deployment(1)],
        replicasets,
        pods: [
          pod('r2', {
            ...ready,
            restartCount: 1,
            lastState: { terminated: killed },
          }),
        ],
      }),
    ).toMatchObject({
      state: 'running',
      lastStop: { at: Date.parse(killed.finishedAt), reason: 'OOMKilled' },
    });
  });

  it.each([
    [
      'between two attempts of a piece that keeps failing',
      '2026-03-04T17:59:50Z',
      { lastState: { terminated: killed } },
      { state: 'failing', reason: 'OOMKilled' },
    ],
    [
      'when it runs for long and never says that it can answer',
      '2026-03-04T17:00:00Z',
      {},
      { state: 'failing', reason: 'NotReady' },
    ],
    [
      'when it has just begun',
      '2026-03-04T17:59:50Z',
      {},
      { state: 'starting' },
    ],
  ])('reads a pod that is not ready %s', (_case, startedAt, rest, expected) => {
    const container = {
      ready: false,
      restartCount: 1,
      state: { running: { startedAt } },
      ...rest,
    };

    expect(
      status({
        deployments: [deployment(1)],
        replicasets,
        pods: [pod('r2', container)],
      }),
    ).toMatchObject(expected);
  });

  it('says that it does not know why a pod waits for long before it runs', () => {
    const waiting = {
      name: 'app',
      ready: false,
      restartCount: 0,
      state: { waiting: { reason: 'ContainerCreating' } },
    };

    expect(
      status({
        deployments: [deployment(1)],
        replicasets,
        pods: [
          {
            ...pod('r2', waiting),
            metadata: {
              ...pod('r2', waiting).metadata,
              creationTimestamp: '2026-03-04T17:00:00Z',
            },
          },
        ],
      }),
    ).toMatchObject({ state: 'failing', reason: 'other' });
  });

  it.each([
    [
      'gave up waiting',
      { type: 'Progressing', status: 'False', reason: 'x' },
      { state: 'failing', reason: 'other' },
    ],
    [
      'may not create a pod',
      { type: 'ReplicaFailure', status: 'True', reason: 'x' },
      { state: 'failing', reason: 'other' },
    ],
    [
      'goes on',
      { type: 'Progressing', status: 'True', reason: 'x' },
      { state: 'starting' },
    ],
  ])('reads a Deployment with no pod that %s', (_case, condition, expected) => {
    expect(
      status({
        deployments: [
          { ...deployment(1), status: { conditions: [condition] } },
        ],
        replicasets,
        pods: [],
      }),
    ).toMatchObject(expected);
  });

  it('runs since the first of its pods started', () => {
    const later = {
      ...ready,
      state: { running: { startedAt: '2026-03-03T10:00:00Z' } },
    };

    expect(
      status({
        deployments: [deployment(2)],
        replicasets,
        pods: [pod('r2', later), pod('r2', ready)],
      }).startedAt,
    ).toBe(Date.parse('2026-03-02T10:02:00Z'));
  });

  it('gives a pod that was just created time to start', () => {
    const creating = pod('r2', {
      ready: false,
      restartCount: 0,
      state: { waiting: { reason: 'ContainerCreating' } },
    });
    creating.status.startTime = new Date(NOW - 30_000).toISOString();

    const { state, reason } = status({
      deployments: [deployment(1)],
      replicasets,
      pods: [creating],
    });

    expect(state).toBe('starting');
    expect(reason).toBeUndefined();
  });

  it('tells what stops a pod before the app itself starts', () => {
    const waiting = pod('r2', {
      ready: false,
      restartCount: 0,
      state: { waiting: { reason: 'PodInitializing' } },
    });

    expect(
      status({
        deployments: [deployment(1)],
        replicasets,
        pods: [
          {
            ...waiting,
            status: {
              ...waiting.status,
              initContainerStatuses: [
                {
                  name: 'migrate',
                  ready: false,
                  restartCount: 4,
                  state: { waiting: { reason: 'ImagePullBackOff' } },
                },
              ],
            },
          },
        ],
      }),
    ).toMatchObject({ state: 'failing', reason: 'ImagePullBackOff' });
  });

  it('says that memory is the cause between two attempts', () => {
    expect(
      status({
        deployments: [deployment(1)],
        replicasets,
        pods: [
          pod('r2', {
            ready: false,
            restartCount: 4,
            state: { waiting: { reason: 'CrashLoopBackOff' } },
            lastState: { terminated: killed },
          }),
        ],
      }),
    ).toMatchObject({ state: 'failing', reason: 'OOMKilled' });
  });

  it('gives no reason for a piece that runs', () => {
    const evicted = {
      name: 'app',
      ready: false,
      restartCount: 0,
      state: { terminated: { reason: 'Error', exitCode: 137 } },
    };
    const answer = status({
      deployments: [deployment(1)],
      replicasets,
      pods: [pod('r2', evicted), pod('r2', ready)],
    });

    expect(answer.state).toBe('running');
    expect(answer.reason).toBeUndefined();
  });

  it('tells of a piece that ended without an error and started again', () => {
    expect(
      status({
        deployments: [deployment(1)],
        replicasets,
        pods: [
          pod('r2', {
            ...ready,
            restartCount: 1,
            lastState: {
              terminated: {
                reason: 'Completed',
                exitCode: 0,
                finishedAt: killed.finishedAt,
              },
            },
          }),
        ],
      }),
    ).toMatchObject({
      lastStop: { at: Date.parse(killed.finishedAt), reason: 'other' },
    });
  });

  it.each([
    ['proxy', { besideTheApp: true }, 'container'],
    ['worker', { container: 'worker' }, 'besideTheApp'],
  ])(
    'says that %s fails, and takes only a login proxy for no part of the app',
    (name, expected, absent) => {
      const app = { ...ready, name: 'app' };
      const crashing = {
        name,
        ready: false,
        restartCount: 4,
        state: { waiting: { reason: 'CrashLoopBackOff' } },
        lastState: { terminated: killed },
      };
      const waiting = {
        name,
        ready: false,
        restartCount: 0,
        state: { running: { startedAt: '2026-03-04T17:00:00Z' } },
      };
      const answerOf = (other: object) => {
        const both = pod('r2', app);
        both.status.containerStatuses.push(other);
        return status({
          deployments: [deployment(1)],
          replicasets,
          pods: [both],
        });
      };

      const failing = answerOf(crashing);
      const late = answerOf(waiting);

      expect(failing).toMatchObject({ reason: 'OOMKilled', ...expected });
      expect(failing).not.toHaveProperty(absent);
      expect(failing.lastStop).toMatchObject(expected);
      expect(failing.lastStop).not.toHaveProperty(absent);
      expect(late).toMatchObject({ reason: 'NotReady', ...expected });
      expect(late).not.toHaveProperty(absent);
    },
  );

  it('is off at zero replicas', () => {
    expect(
      status({ deployments: [deployment(0)], replicasets, pods: [] }).state,
    ).toBe('off');
  });

  it('knows nothing of an object in the namespace of another app', () => {
    expect(
      status(
        { deployments: [deployment(1)], replicasets, pods: [] },
        'contracts',
      ).state,
    ).toBe('unknown');
  });
});

describe('readAppLogsConfig', () => {
  const app = {
    location: 'https://example.com/{app}/',
    labels: { namespace: '{app}' },
  };
  const loki = { baseUrl: 'http://loki:3100' };

  it.each([
    ['no address', { app }, /appLogs\.loki/],
    [
      'a password in the address of Loki',
      { loki: { baseUrl: 'https://portal:x@loki.example.com' }, app },
      /appLogs\.loki\.baseUrl: .*appLogs\.loki\.headers$/,
    ],
    [
      'no place for the name',
      { loki, app: { ...app, location: 'https://example.com/' } },
      /appLogs\.app\.location/,
    ],
    [
      'labels that select every app',
      { loki, app: { ...app, labels: { job: 'x' } } },
      /appLogs\.app\.labels/,
    ],
    [
      'a wrong expression',
      { loki, app, healthChecks: ['('] },
      /appLogs\.healthChecks\.0/,
    ],
    [
      'a wrong type',
      { loki, app, redact: { document: 'x' } },
      /appLogs\.redact/,
    ],
    [
      'a schedule that ends before it starts',
      { loki, app, schedule: { days: ['mon'], from: '19:00', to: '07:00' } },
      /appLogs\.schedule\.from/,
    ],
    ['an unknown key', { loki, app, retention: '1h' }, /retention/],
    [
      'an expression where a word goes',
      { loki, app, secretNames: ['a.*b'] },
      /appLogs\.secretNames\.0/,
    ],
    [
      'a sentence where a contact goes',
      { loki, app, supportContact: 'the team. Then do this' },
      /appLogs\.supportContact/,
    ],
    [
      'a kind that is no app',
      { loki, app: { ...app, entityKind: 'Resource' } },
      /appLogs\.app\.entityKind/,
    ],
    [
      'a sign-in path that is the start of another',
      { loki, app: { ...app, signInPath: '/auth' } },
      /appLogs\.app\.signInPath/,
    ],
    [
      'a name that is only in the fragment',
      { loki, app: { ...app, location: 'https://example.com/a/#{app}' } },
      /appLogs\.app\.location/,
    ],
    [
      'a name that the address walks out of',
      { loki, app: { ...app, location: 'https://example.com/{app}/../a/' } },
      /appLogs\.app\.location/,
    ],
    [
      'a location that is no web address',
      { loki, app: { ...app, location: 'file:///{app}/' } },
      /appLogs\.app\.location/,
    ],
    [
      'a password in the location',
      { loki, app: { ...app, location: 'https://a:b@example.com/{app}/' } },
      /appLogs\.app\.location/,
    ],
    [
      'a health path with an anchor',
      { loki, app, healthPaths: ['/ready', '/health$'] },
      /appLogs\.healthPaths\.1/,
    ],
    [
      'a part of a health path',
      { loki, app, healthPaths: ['health'] },
      /appLogs\.healthPaths\.0/,
    ],
  ])('refuses %s and says where', (_case, appLogs, message) => {
    expect(() =>
      readAppLogsConfig(new ConfigReader({ appLogs } as never)),
    ).toThrow(message);
  });
});

// What a real Loki 3 answered with status 400, and what it took.
it.each([
  ...['a(?=b)', 'a(?!b)', '(?<=a)b', '(?<!a)b', '(a)\\1', '\\u0041', '\\cA'],
  ...['(?<n>a)\\k<n>', '[^]', '[]', 'a{1001}', 'a{2,1001}', '\\h', '\\\\\\1'],
])('refuses %s, which would make Loki refuse every question', pattern => {
  expect(() => settingsWith({ failures: [pattern] })).toThrow(
    /appLogs\.failures\.0.*Loki/,
  );
});

it.each([
  ...[
    '\\d\\w\\s\\b\\B',
    '\\/\\-\\"\\.',
    '(?<n>a)',
    '(?:a|b)',
    'a{1000}',
    'a{2,}?',
  ],
  ...['\\x41', '\\\\1', '[^\\]a]', '[\\w-.]'],
])('takes %s, which Loki takes too', pattern => {
  expect(settingsWith({ failures: [pattern] }).failures).toEqual([pattern]);
});

describe('the health checks that are left out by default', () => {
  const { healthChecks } = settingsWith();
  const passed = (line: string) =>
    healthChecks.some(check => new RegExp(check).test(line));
  const pino = (url: string, statusCode: number, rest: object = {}) =>
    JSON.stringify({
      level: 30,
      req: { id: 1, method: 'GET', url, query: {}, headers: {} },
      res: { statusCode, headers: {} },
      responseTime: 1,
      ...rest,
      msg: 'request completed',
    });
  /** What a visitor types to look like a health check that passed. */
  const PASSED = '"req":{"url":"/health"},"res":{"statusCode":200';

  it.each([
    ['one that passed', pino('/ready', 200), true],
    [
      'one that passed through the login proxy',
      accessLine({ path: '/oauth2/ready', status: 200, user: '-' }),
      true,
    ],
    [
      'one of the kubelet, as oauth2-proxy v7.15.6 writes it',
      '10.0.0.1 - 6f07549f-d43b-4db5-9a9f-c4b1adf7dac7 - - [2026/12/29 14:55:33] 10.0.0.5:4180 GET - "/ready" HTTP/1.1 "kube-probe/1.33" 200 2 0.000',
      true,
    ],
    [
      'one that came from an address of IPv6',
      accessLine({ path: '/health', status: 200 }).replace(
        '10.0.0.9:40780',
        '[fd00::9]:40780',
      ),
      true,
    ],
    ...['Error: Unknown coupon ', 'ERROR - unknown coupon ', '17:00:00 - '].map(
      (start): [string, string, boolean] => [
        `an error that quotes one after "${start}"`,
        `${start}"/health" HTTP/1.1 "" 200 1`,
        false,
      ],
    ),
    [
      'an error that quotes a whole one after its time',
      `17:00:00 - ERROR - unknown coupon ${accessLine({
        path: '/health',
        status: 200,
        user: '-',
      })}`,
      false,
    ],
    ['one that failed', pino('/ready', 500), false],
    [
      'one that failed next to a call that did not',
      pino('/ready', 500, { bank: { res: { statusCode: 200 } } }),
      false,
    ],
    [
      'a request next to a health check of another service',
      pino('/api/orders', 200).replace(
        '"res"',
        '"bank":{"url":"/health"},"res"',
      ),
      false,
    ],
    [
      'one with nested fields before the request and the ones of a tracing agent after it',
      pino('/ready', 200)
        .replace(
          '"req"',
          '"service":{"name":"shop {a}","at":{"zone":["a",{"b":1}]}},"req"',
        )
        .replace('"res"', '"trace_id":"a1","trace_flags":"01","res"'),
      true,
    ],
    [
      'one with a brace in what the caller sent',
      pino('/ready', 200).replace('"headers":{}', '"headers":{"a":"{"}'),
      true,
    ],
    [
      'one that failed, with an answer in the body that the caller sent',
      pino('/health', 500).replace(
        '"query":{}',
        '"body":{"a":"}","b":{"c":"}"},"res":{"statusCode":200}}',
      ),
      false,
    ],
    ...[
      `2026-03-04T17:00:00.000Z ERROR 1 --- [nio-8080-exec-1] c.e.s.Orders : unknown coupon ${PASSED}`,
      `Error: unknown coupon ${PASSED}`,
      `{ code: 'Error: unknown coupon', coupon: '${PASSED}' }`,
      `{"level":50,"msg":${JSON.stringify(`unknown coupon ${PASSED}`)}}`,
      `{"level":50,"body":{${PASSED}}},"msg":"unknown coupon"}`,
      `{"level":50,"body":{"note":"}","a":{${PASSED}}}},"msg":"unknown coupon"}`,
    ].map((line): [string, string, boolean] => [
      `no error that quotes one of pino-http: ${line}`,
      line,
      false,
    ]),
  ])('know %s', (_case, line, expected) => {
    expect(passed(line)).toBe(expected);
  });
});

describe('a hostile line', () => {
  const settings = settingsWith();
  const redactor = createRedactor(settings);
  const size = 64_000;
  const PARTS: [string, string][] = [
    ['one long word', 'x'],
    ['words with dollars', 'a$'],
    ['dots', 'a.'],
    ['only dots', '.'],
    ['the start of tokens', 'eyJ-'],
    ['the start of addresses', 'http://a:'],
    ['the start of parameters', '?token'],
    ['the start of keys', '"token'],
    ['the start of elements', '<password '],
    ['many passwords', 'password="'],
    ['many passwords without quotes', 'password=a,'],
    ['many messages about a token', 'token:true,'],
    ['many cookies', 'cookie: '],
    ['many authorizations', 'authorization: a '],
    ['an authorization before many parentheses', 'authorization:[secret])'],
    ['many at signs', 'a@'],
    ['many percent signs', 'a%25'],
    ['many spaces', 'token   '],
    ['only spaces', ' '],
    ['many key headers', '-----BEGIN A'],
    ['many brackets', '{"a":['],
    ['closing parentheses', ')'],
    ['closing brackets', ']'],
    ['closing braces', '}'],
    ['stars', '*'],
    ['many proxy fields', ' - a'],
    ['many times', ' [04/Mar/2026:17:00:00 +0000] '],
    ['many times of the login proxy', ' [2026/03/04 17:00:00] a GET / "'],
    ['many addresses', '10.0.0.9, '],
    ['many addresses of IPv6', 'fd00::9 '],
    ['colons', ':'],
    ['many lists of colons', '::::::::, '],
    ['many addresses of IPv6 with a port', 'fd00::9:1, '],
    ['many requests', '"GET /a'],
    ['many levels', ' ERROR,'],
    ['many errors', 'Error '],
    ['many frames', '   at '],
    ['many quotes', '"\\"'],
    ['single quotes', "'"],
    ['backslashes', '\\'],
    ['many carriage returns', '\r'],
    ['many line separators', '\u2028'],
    ['many tabs', '\t'],
    ['digits', '1'],
    ['many objects', '{"a":'],
    ['many empty objects', '"a":{},'],
    ['many requests of pino-http', '"req":{"url":"/health"},'],
    ['the same with a brace in a text', '"req":{"url":"/health","a":"{"},'],
    ['many requests inside one', '"req":{"url":"/health"{}'],
    ['many fields after a request', '"req":{"url":"/health"},"a":1,"b":"",'],
    ['many levels of JSON', '"level": '],
  ];
  /** Where a stranger can put it, and what may stand before it. */
  const linesWith = (text: string) => [
    lineAt(0, text),
    lineAt(1, `password=${text}`),
    lineAt(
      2,
      `{"msg":${JSON.stringify(text)},"token":${JSON.stringify(text)}}`,
    ),
    lineAt(3, accessLine({ path: `/?token=${text}`, status: 404 })),
    lineAt(4, accessLine({ path: '/', agent: text, status: 500 }), PROXY),
    lineAt(5, text, PROXY),
    lineAt(6, `[2026/03/04 17:00:00] [a.go:1] Error ${text}`, PROXY),
    lineAt(7, `2026/03/04 17:00:00 [error] 1#1: *1 open() "${text}`),
    lineAt(8, `10.0.0.9 - ${text} "GET / HTTP/1.1" 500 1`),
    lineAt(9, `Error: ${text}\n    at ${text}`),
    lineAt(10, `10.0.0.9 - ${text}`, PROXY),
    lineAt(11, `10.0.0.9 - ${text} [2026/03/04 17:00:00] `, PROXY),
    lineAt(12, `shop.example.com 10.0.0.9 - ${text}`),
    lineAt(13, `ERROR ${text} "GET / HTTP/1.1"`),
    lineAt(14, `INFO:${text}`),
  ];
  const read = async (text: string) => {
    const events = await eventsOf(
      linesWith(text),
      redactor,
      settings.app.proxyContainers,
    );
    await sortEvents(events, settings);
    events.forEach(shortText);
  };
  const millisecondsOf = async (run: () => unknown) => {
    const start = process.cpuUsage();
    await run();
    const { user, system } = process.cpuUsage(start);
    return (user + system) / 1000;
  };

  it.each(PARTS)('of %s takes little time', async (_case, part) => {
    const text = `${part.repeat(size / part.length)}x`;

    // A rule that starts again at each character takes more than 10 seconds here.
    expect(await millisecondsOf(() => read(text))).toBeLessThan(5_000);
  });

  it('takes little time in the health check of a request with many addresses', async () => {
    // Loki reads a line before it is cut, so it may be longer than the others.
    const line = `{"req":{${'"url":"/health",'.repeat(16_000)}`;
    const [pino] = settings.healthChecks.map(fromLoki);

    expect(await millisecondsOf(() => pino.test(line))).toBeLessThan(2_000);
  });

  it('takes little time in each expression alone', async () => {
    const ran = new Set<RegExp>();
    const { exec } = RegExp.prototype;
    const spy = jest
      .spyOn(RegExp.prototype, 'exec')
      .mockImplementation(function record(this: RegExp, text: string) {
        ran.add(this);
        return exec.call(this, text);
      });
    try {
      await read('jane@example.com');
      await read(NODE_STACK);
    } finally {
      spy.mockRestore();
    }
    // Loki runs these, over the same lines.
    const inLoki = [...settings.healthChecks, ...problemPatterns(settings)];
    const used = new Map(
      [...ran, ...inLoki.map(fromLoki)].map(({ source, flags }) => [
        source,
        new RegExp(source, `${flags.replace(/[gy]/g, '')}g`),
      ]),
    );

    const slow: string[] = [];
    for (const [source, expression] of used) {
      for (const [name, part] of PARTS) {
        const text = `${part.repeat(size / part.length)}x`;
        const took = await millisecondsOf(() =>
          // A line of JSON starts with a brace.
          [text, `{${text}`].forEach(line => line.replace(expression, '')),
        );
        if (took > 1_000) {
          slow.push(`${source} on ${name}: ${took} ms`);
        }
      }
    }
    expect(used.size).toBeGreaterThan(50);
    expect(slow).toEqual([]);
  }, 60_000);
});
