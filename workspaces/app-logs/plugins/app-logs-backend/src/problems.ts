import { type AppLogsSettings, proxyAccess } from './config';
import {
  GAVE_UP_SECONDS,
  type LogEvent,
  otherFacts,
  PERSON_LEFT,
  type Question,
  type RequestOf,
  shortText,
  turns,
} from './events';

export const PROBLEM_KINDS = [
  'did_not_start',
  'app_error',
  'unhealthy',
  'unreachable',
  'sign_in_down',
  'refused_request',
  'sign_in',
] as const;
export type ProblemKind = (typeof PROBLEM_KINDS)[number];

/** What an event means for the person: a problem, noise, a visitor who did not sign in, a health check or plain activity. */
type Meaning = ProblemKind | 'noise' | 'visitor' | 'health' | 'activity';

const SAME_REQUEST_MS = 3_000;
/** Lines that only their time ties together are about the same thing within this time. */
const SAME_FAILURE_MS = 300;
/** The same, when several failures share those moments. */
const NEXT_TO_MS = 30;
/**
 * A proxy writes why a request failed before the request itself, but the two
 * go through two outputs, so the first may get a slightly later time.
 */
const OUT_OF_ORDER_MS = 5;
/** How many of the latest failures a new line is compared with. */
const MAX_COMPARED = 50;
const MAX_TEXT = 1_500;
const MAX_FACTS = 300;
const MAX_FRAMES = 6;
/** The lines of a stack that say what went wrong, the ones of its cause included. */
const CLASS_LINE =
  /^\s*(?:caused by: |suppressed: |\[cause\]: |code: |(?:[\w$]+\.)*[\w$]*(?:Exception|Error|Throwable)(?:\$\w+)?(?: \[\w+\])?(?::|$))/i;
const LIBRARY_FRAME =
  /node_modules|node:|\(internal\/|site-packages|<anonymous>/;
/** What a request logger says about a failure it did not cause. */
const GENERIC_ERROR = /(?:^|: )failed with status code \d+$/;
/** What Spring Boot writes before each message, the name of the thread included. */
const SPRING_START =
  /^[\d-]+[T ][\d:.,+Z-]+ +[A-Z]+ +\d+ --- (?:\[[^\]\n]*\] *){1,3}\S+ +:/;
/** What login proxies and web servers say when the piece behind them does not answer. */
const UPSTREAM_ERROR =
  /Error proxying to upstream server|while connecting to upstream|while reading response header from upstream|could not be resolved|upstream prematurely closed|upstream timed out|^http\.log\.error/m;
const CANCELLED = /context canceled/;
/** nginx writes this level when it cannot start. */
const NGINX_STOPPED = /^[\d/: ]+\[emerg\] /;
/** Parts of a text that differ from one failure to the next. */
const IDENTIFIER =
  /\b(?:[0-9a-f]{8}-[0-9a-f-]{27}|(?=[a-f]*\d)[0-9a-f]{8,})\b|\d+/gi;
const MAX_SHAPE = 400;
/** Kinds that are about the piece behind a proxy, which the line of the proxy does not name. */
const ABOUT_THE_PIECE_BEHIND = new Set<ProblemKind>([
  'app_error',
  'unhealthy',
  'unreachable',
  'refused_request',
]);
export const READS = new Set(['GET', 'HEAD', 'OPTIONS']);
const GATEWAY_STATUSES = new Set([502, 503, 504]);

export interface Problem {
  kind: ProblemKind;
  /** Undefined when no line says which piece it is about. */
  resource?: string;
  count: number;
  first: number;
  last: number;
  status?: number;
  route?: string;
  text: string;
}

export interface Sorted {
  problems: Problem[];
  /** Events that are neither a problem, nor noise, nor a visitor's. */
  activity: LogEvent[];
  /** Every request of the app's own people, the failed ones included. */
  requests: LogEvent[];
  /** Requests whose person soon left the page, before the answer. */
  cancelled: Set<LogEvent>;
  noise: number;
  visitors: number;
  /** Attempts to save something that a login proxy refused because nobody was signed in. */
  refusedWrites: LogEvent[];
  /** A line was cut before it said whether it is a failure. */
  tooLong: boolean;
}

export type ProblemRules = Pick<
  AppLogsSettings,
  'app' | 'healthPaths' | 'noise' | 'startFailures' | 'failures' | 'ownCode'
>;

/** What Loki looks for when it searches a whole period for problems. */
export function problemPatterns(
  rules: Pick<ProblemRules, 'startFailures' | 'failures'>,
): string[] {
  return [
    ...['error', 'exception', 'fatal', 'panic', 'severe', 'critical'].map(
      word => `(?i)${word}`,
    ),
    ...['traceback', 'failure', 'context canceled'].map(word => `(?i)${word}`),
    '(?:level|levelname|severity)": *(?:[5-9]|[1-9][0-9])[0-9]',
    '(?i)(?:: *"|\\[|level="?)(?:err|crit|emerg|alert)(?:["\\],\\s]|$)',
    '[".]status(?:_?[Cc]ode)?": *"?[45][0-9][0-9]',
    '" [45][0-9][0-9] [0-9-]+',
    '^\\s+at ',
    '^\\s+\\.\\.\\. [0-9]+ ',
    '^Caused by: ',
    // It says that the lines after it are a visitor's.
    '\\] Invalid redirect ',
    ...rules.startFailures,
    ...rules.failures,
  ];
}

/**
 * Requests that a login proxy refused to someone who did not sign in. A
 * scanner can write thousands of them, so the search for problems skips them.
 * Not the ones who left before an answer, because the wait may be a problem.
 */
export const REFUSED_VISITOR = `${proxyAccess(
  '-',
)}.*" (?:[1-3][0-9][0-9]|4(?:[0-8][0-9]|9[0-8])) [0-9]+ [0-9.]+$`;

export async function sortEvents(
  events: LogEvent[],
  rules: ProblemRules,
): Promise<Sorted> {
  const letOthersRun = turns();
  const saysOneOf = (patterns: string[]) => {
    const all = patterns.map(pattern => new RegExp(pattern));
    return (event: LogEvent) =>
      event.said !== '' && all.some(pattern => pattern.test(event.said));
  };
  const isNoise = saysOneOf(rules.noise);
  const isStartFailure = saysOneOf(rules.startFailures);
  const isFailure = saysOneOf(rules.failures);
  const healthPath = new RegExp(`^(?:${rules.healthPaths.join('|')})$`);
  const isHealthCheck = ({ path, probe }: RequestOf) =>
    probe || healthPath.test(path);
  const { signInPath } = rules.app;
  const cancelled = cancelledRequests(events);
  const byTrace = requestsBy(events, ({ traceId }) => traceId);
  const isOfRequest = ({ named, traceId = '' }: LogEvent) =>
    named !== undefined || byTrace.has(traceId);

  const meaningOf = (event: LogEvent): Meaning => {
    if (event.authentication) {
      return event.authentication === 'failure' ? 'sign_in' : 'activity';
    }
    if (cancelled.has(event)) {
      return gaveUp(event) ? 'unreachable' : 'noise';
    }
    if (isNoise(event)) {
      return 'noise';
    }
    // A warning often quotes what a visitor sent.
    const saysStartFailed =
      !['info', 'warn'].includes(event.level) && isStartFailure(event);
    // An app that answers has started, so there the words tell of an error.
    if (saysStartFailed && !isOfRequest(event)) {
      return 'did_not_start';
    }
    if (!event.request) {
      return !event.server && (saysStartFailed || isFailure(event))
        ? 'app_error'
        : kindOfText(event);
    }
    if (isHealthCheck(event.request)) {
      return kindOfHealthCheck(event, event.request);
    }
    return kindOfRequest(event, event.request, signInPath);
  };

  const told: Told[] = [];
  const activity: LogEvent[] = [];
  const requests: LogEvent[] = [];
  const refusedWrites: LogEvent[] = [];
  let noise = 0;
  let visitors = 0;
  let tooLong = false;
  for (const event of events) {
    const { request } = event;
    const meaning = meaningOf(event);
    if (request && meaning !== 'visitor' && !isHealthCheck(request)) {
      requests.push(event);
    }
    if (meaning === 'noise') {
      noise += 1;
    } else if (meaning === 'visitor') {
      visitors += 1;
      if (request?.status === 401 && !READS.has(request.method)) {
        refusedWrites.push(event);
      }
    } else if (meaning === 'activity') {
      activity.push(event);
      tooLong ||= event.cut && event.level === 'unknown';
    } else if (meaning !== 'health') {
      told.push({ kind: meaning, event });
    }
    await letOthersRun();
  }
  const problems = new Map<string, Problem>();
  for (const failure of await failuresOf(told, events, byTrace, signInPath)) {
    addTo(problems, failure, rules.ownCode);
    await letOthersRun();
  }
  return {
    problems: [...problems.values()].sort(
      (a, b) =>
        PROBLEM_KINDS.indexOf(a.kind) - PROBLEM_KINDS.indexOf(b.kind) ||
        b.last - a.last,
    ),
    activity,
    requests,
    cancelled: new Set([...cancelled].filter(event => !gaveUp(event))),
    noise,
    visitors,
    refusedWrites,
    tooLong,
  };
}

function gaveUp({ request }: LogEvent): boolean {
  return (request?.seconds ?? 0) >= GAVE_UP_SECONDS;
}

/**
 * The proxy writes that a person left the page as one line, and the request
 * that ended with it as another, with a status that looks like a failure.
 * Each line of the first kind explains one request and no more, and so does
 * the reason of a real failure. A web server may write both in one line.
 */
function cancelledRequests(events: LogEvent[]): Set<LogEvent> {
  const cancelled = new Set<LogEvent>();
  const texts = new Map<string, LogEvent[]>();
  const requests = new Map<string, LogEvent[]>();
  for (const event of events.filter(({ server }) => server)) {
    const { request, said } = event;
    if (!request) {
      if (CANCELLED.test(said) || UPSTREAM_ERROR.test(said)) {
        addIn(texts, writerOf(event), event);
      }
    } else if (CANCELLED.test(said) || request.status === PERSON_LEFT) {
      cancelled.add(event);
    } else if (GATEWAY_STATUSES.has(request.status)) {
      addIn(requests, writerOf(event), event);
    }
  }
  for (const [writer, reasons] of texts) {
    withReason(reasons, requests.get(writer) ?? [], ({ time }) => time)
      .filter(([reason]) => CANCELLED.test(reason.said))
      .forEach(([, request]) => cancelled.add(request));
  }
  return cancelled;
}

function writerOf(event: LogEvent): string {
  return `${event.pod}/${event.container}`;
}

function kindOfHealthCheck(
  { server }: LogEvent,
  { status, signedIn }: RequestOf,
): Meaning {
  if (status >= 500) {
    // An app that writes the line was there to answer.
    return server ? 'unreachable' : 'unhealthy';
  }
  if (status < 400) {
    return 'health';
  }
  return signedIn === false ? 'visitor' : 'refused_request';
}

function kindOfRequest(
  { server, said, errorType, stack }: LogEvent,
  { status, signedIn, path }: RequestOf,
  signInPath: string,
): Meaning {
  if (status >= 500) {
    if (server && path.startsWith(signInPath)) {
      return 'sign_in_down';
    }
    // The status alone does not say it: a piece may answer 502 or 503 itself.
    return server && UPSTREAM_ERROR.test(said) ? 'unreachable' : 'app_error';
  }
  if (signedIn === false) {
    return 'visitor';
  }
  if (server && status === 401 && signedIn === undefined) {
    return 'sign_in';
  }
  if (status >= 400) {
    return 'refused_request';
  }
  // The app may fail after its answer began, when the status is already sent.
  return !server && (errorType || stack) ? 'app_error' : 'activity';
}

function kindOfText(event: LogEvent): Meaning {
  const { said, server, level } = event;
  if (server) {
    if (CANCELLED.test(said)) {
      return 'noise';
    }
    if (UPSTREAM_ERROR.test(said)) {
      return 'unreachable';
    }
    if (NGINX_STOPPED.test(said)) {
      return 'did_not_start';
    }
    // What else goes wrong in a login proxy concerns the sign-in.
    if (/\] ERROR: /.test(said)) {
      return 'sign_in_down';
    }
    return /\] Error /.test(said) ? 'sign_in' : 'activity';
  }
  return level !== 'error' || saysNothing(event) ? 'activity' : 'app_error';
}

function saysNothing(event: LogEvent): boolean {
  const { message, errorType, stack } = event;
  return (
    !errorType &&
    !stack &&
    !message.replace(SPRING_START, '').trim() &&
    !otherFacts(event)
  );
}

/** An event that tells of a problem, and what it says of it alone. */
interface Told {
  kind: ProblemKind;
  event: LogEvent;
}

/** One thing that went wrong once, with every event that tells of it. */
interface Failure {
  told: Told[];
  /** What was asked, when a line says it. */
  request?: RequestOf;
}

/**
 * One failed request writes several lines: the error, the request and the lines
 * of each proxy. They count once. A trace id or an equal request ties them
 * together. Time alone does it only within a moment, and when no other pair is
 * possible: an error with the route of another one sends the reader to the
 * wrong place.
 */
async function failuresOf(
  told: Told[],
  events: LogEvent[],
  byTrace: Map<string, LogEvent[]>,
  signInPath: string,
): Promise<Failure[]> {
  const letOthersRun = turns();
  const asked = await askedOnes(told.filter(({ event }) => event.request));
  const byRequest = new Map<LogEvent, Failure>();
  for (const failure of asked) {
    failure.told.forEach(({ event }) => byRequest.set(event, failure));
  }
  const failures = [...asked];
  const add = (failure: Failure) => {
    failures.push(failure);
    return failure;
  };

  const proxyLines = new Map<string, Failure[]>();
  const loose: Failure[] = [];
  const withoutRequest = new Map<string, Failure>();
  for (const one of told) {
    await letOthersRun();
    const { event, kind } = one;
    const { traceId, time } = event;
    if (event.request) {
      continue;
    }
    if (event.server) {
      addIn(proxyLines, `${writerOf(event)} ${kind}`, add({ told: [one] }));
      continue;
    }
    const ofTrace = traceId ? byTrace.get(traceId) : undefined;
    const ended = ofTrace && requestOf(event, ofTrace);
    const before = traceId ? withoutRequest.get(traceId) : undefined;
    const isSame =
      before &&
      time - lastOf(before) <= SAME_REQUEST_MS &&
      !areDifferent(event.named, questionNamedBy(before));
    const known = ended ? byRequest.get(ended) : isSame && before;
    if (known) {
      known.told.push(one);
      continue;
    }
    const failure = add({ told: [one], request: ended?.request });
    if (ended) {
      byRequest.set(ended, failure);
    } else if (traceId) {
      withoutRequest.set(traceId, failure);
    }
    if (!ofTrace && kind !== 'did_not_start') {
      loose.push(failure);
    }
  }

  const tied = new Set<Failure>();
  const tie = (pairs: [Failure, Failure][]) => {
    for (const [text, request] of pairs) {
      request.told.push(...text.told);
      tied.add(text);
    }
  };
  // A proxy writes why it failed right next to the request.
  for (const texts of proxyLines.values()) {
    await letOthersRun();
    const [{ kind, event }] = texts[0].told;
    tie(
      withReason(
        texts,
        asked.filter(
          ({ told: lines, request }) =>
            lines.some(line => writerOf(line.event) === writerOf(event)) &&
            (kind === 'unreachable'
              ? GATEWAY_STATUSES.has(request!.status)
              : request!.path.startsWith(signInPath)),
        ),
        timeOf,
      ),
    );
  }
  const unexplained = asked.filter(
    ({ told: lines }) =>
      !lines.some(
        ({ kind, event }) =>
          kind === 'unreachable' ||
          kind === 'unhealthy' ||
          !event.request ||
          tellsWhy(event),
      ),
  );
  const byAction = requestsBy(events, ({ request }) => actionOf(request!));
  for (const moment of apart([...loose, ...unexplained], SAME_FAILURE_MS)) {
    await letOthersRun();
    tie(pairsOfMoment(moment, byAction));
  }
  return failures.filter(failure => !tied.has(failure)).flatMap(eachError);
}

/**
 * Ties the errors of one moment to its requests. The status in an error may be
 * the one that another service gave, so time and status together never say that
 * an error belongs to a refusal.
 */
function pairsOfMoment(
  moment: Failure[],
  byAction: Map<string, LogEvent[]>,
): [Failure, Failure][] {
  const failed: Failure[] = [];
  const refused = new Map<string, Failure[]>();
  const refusedAt = new Map<number, number[]>();
  for (const one of moment.filter(({ request }) => request)) {
    const { status } = one.request!;
    if (status >= 500) {
      failed.push(one);
    } else {
      addIn(refused, questionOf(one.request!), one);
      addIn(refusedAt, status, timeOf(one));
    }
  }
  for (const error of moment.filter(({ request }) => !request)) {
    const refusal = refusalNamedBy(error, byAction);
    ((refusal && refused.get(refusal)) || failed).push(error);
  }
  /** A refusal with the status of the error stands as near as the failure, so the error may belong to either one. */
  const isInDoubt = ([error, request]: [Failure, Failure]) => {
    const time = timeOf(error);
    const reach = Math.max(Math.abs(timeOf(request) - time), NEXT_TO_MS);
    return (
      questionNamedBy(error) === undefined &&
      (refusedAt.get(statusIn(error) ?? 0) ?? []).some(
        other => Math.abs(other - time) <= reach,
      )
    );
  };
  return [
    ...[...refused.values()].flatMap(onlyPairs),
    ...onlyPairs(failed).filter(pair => !isInDoubt(pair)),
  ];
}

/**
 * The refused request that an error names, with the status that it holds. When
 * the same action also failed near it, or ended in any other way right next to
 * it, nothing says which of the two the error is about.
 */
function refusalNamedBy(
  error: Failure,
  byAction: Map<string, LogEvent[]>,
): string | undefined {
  const named = questionNamedBy(error);
  const status = statusIn(error);
  if (!named || !status) {
    return undefined;
  }
  const time = timeOf(error);
  const alsoEndedOtherwise = byAction.get(actionOf(named))?.some(event => {
    const { status: other } = event.request!;
    // People often repeat what was refused, and that request says nothing of this one.
    const reach = other >= 500 ? SAME_REQUEST_MS : NEXT_TO_MS;
    return other !== status && Math.abs(event.time - time) <= reach;
  });
  return alsoEndedOtherwise ? undefined : questionOf({ ...named, status });
}

function statusIn({ told }: Failure): number | undefined {
  return told[0].event.errorStatus;
}

function questionNamedBy({ told }: Failure): Question | undefined {
  return told.find(({ event }) => event.named)?.event.named;
}

function areDifferent(one?: Question, other?: Question): boolean {
  return (
    one !== undefined &&
    other !== undefined &&
    (one.method !== other.method || !isSamePath(one.path, other.path))
  );
}

/** One request may end with several errors, and each of them is worth a look. */
function eachError({ told, request }: Failure): Failure[] {
  const bySaying = new Map<string, Told[]>();
  const others: Told[] = [];
  for (const one of told) {
    if (one.event.request || one.event.server) {
      others.push(one);
    } else {
      addIn(bySaying, sayingOf(one.event), one);
    }
  }
  const [first = [], ...rest] = bySaying.values();
  return [[...others, ...first], ...rest].map(lines => ({
    told: lines,
    request,
  }));
}

/** The failed requests, each with the line of every piece that it passed. */
async function askedOnes(told: Told[]): Promise<Failure[]> {
  const letOthersRun = turns();
  const failures: Failure[] = [];
  const byTrace = new Map<string, Failure[]>();
  const byAnswer = new Map<string, Failure[]>();
  for (const one of told) {
    await letOthersRun();
    const { event } = one;
    const { traceId, time } = event;
    const request = event.request!;
    const { status, method, path } = request;
    const answer = `${status} ${method}`;
    // A second line of the same piece is another request.
    const isElsewhere = ({ told: lines }: Failure) =>
      !lines.some(line => placeOf(line.event) === placeOf(event));
    const latest = (lists: Map<string, Failure[]>, key = '') =>
      (lists.get(key) ?? []).slice(-MAX_COMPARED).reverse().filter(isElsewhere);
    const traced = latest(byTrace, traceId);
    const near = latest(byAnswer, answer).filter(
      failure => !(traceId && failure.told.some(line => line.event.traceId)),
    );
    // A browser may give one trace id to many requests.
    const alike = [...traced, ...near].filter(
      other =>
        time - lastOf(other) <= SAME_REQUEST_MS &&
        other.request!.status >= 500 === status >= 500,
    );
    let failure =
      alike.find(other => other.request?.path === path) ??
      alike.find(other => isSamePath(path, other.request!.path)) ??
      (traced.length === 1 && alike.includes(traced[0])
        ? traced[0]
        : undefined);
    if (failure) {
      failure.told.push(one);
    } else {
      failure = { told: [one], request };
      failures.push(failure);
      addIn(byAnswer, answer, failure);
    }
    if (traceId && !traced.includes(failure)) {
      addIn(byTrace, traceId, failure);
    }
  }
  return failures;
}

/** A proxy may take off the start of a path, or put one before it. */
function isSamePath(one: string, other: string): boolean {
  const [short, long] = one.length < other.length ? [one, other] : [other, one];
  return one === other || (short.length > 1 && long.endsWith(short));
}

function requestsBy(
  events: LogEvent[],
  keyOf: (event: LogEvent) => string | undefined,
): Map<string, LogEvent[]> {
  const requests = new Map<string, LogEvent[]>();
  for (const event of events) {
    const key = event.request && keyOf(event);
    if (key) {
      addIn(requests, key, event);
    }
  }
  return requests;
}

/** The request that an error belongs to. One trace may hold many of them, and then only their time tells. */
function requestOf(error: LogEvent, all: LogEvent[]): LogEvent | undefined {
  const possible = all.filter(
    ({ request }) => !areDifferent(error.named, request),
  );
  const own = possible.filter(request => placeOf(request) === placeOf(error));
  const requests = own.length > 0 ? own : possible;
  const isAfter = ({ time }: LogEvent) => time >= error.time;
  const isOne = (some: LogEvent[]) =>
    new Set(some.map(({ request }) => questionOf(request!))).size === 1;
  const near = [NEXT_TO_MS, SAME_FAILURE_MS, SAME_REQUEST_MS]
    .map(reach =>
      requests.filter(({ time }) => Math.abs(time - error.time) <= reach),
    )
    .find(some => some.length > 0);
  if (!isOne(near ?? requests)) {
    return undefined;
  }
  // With none near, one that had ended says nothing of the error.
  const found = near
    ? near.find(isAfter) ?? near[near.length - 1]
    : requests.find(isAfter);
  // Time chose it among others. One that did not fail is then taken only from
  // the same moment, and never with the status of the error, which another
  // service may have given.
  return found &&
    found.request!.status < 500 &&
    (found.request!.status === error.errorStatus ||
      Math.abs(found.time - error.time) > SAME_FAILURE_MS) &&
    !isOne(requests)
    ? undefined
    : found;
}

function addIn<K, T>(lists: Map<K, T[]>, key: K, value: T): void {
  const list = lists.get(key);
  if (list) {
    list.push(value);
  } else {
    lists.set(key, [value]);
  }
}

function actionOf({ method, path }: Question): string {
  return `${method} ${path}`;
}

function questionOf(request: Question & { status: number }): string {
  return `${request.status} ${actionOf(request)}`;
}

/** Caddy writes two lines for a failed request: why it failed, and the access line. */
export function isErrorLog({ server, said }: LogEvent): boolean {
  return server && /^http\.log\.error/m.test(said);
}

function placeOf(event: LogEvent): string {
  const { resource, container } = event;
  return `${resource}/${container}${isErrorLog(event) ? ' errors' : ''}`;
}

function timeOf({ told }: Failure): number {
  return Math.min(...told.map(({ event }) => event.time));
}

function lastOf({ told }: Failure): number {
  return told[told.length - 1].event.time;
}

/**
 * Pairs what a proxy says of why a request failed with that request. The ones
 * that stand right next to each other come first, so that a reason that came
 * late does not take the request of another one.
 */
function withReason<T>(
  reasons: T[],
  requests: T[],
  when: (one: T) => number,
): [T, T][] {
  const near = inOrder(reasons, requests, when, OUT_OF_ORDER_MS, NEXT_TO_MS);
  const paired = new Set(near.flat());
  const isLeft = (one: T) => !paired.has(one);
  return [
    ...near,
    ...inOrder(
      reasons.filter(isLeft),
      requests.filter(isLeft),
      when,
      NEXT_TO_MS,
    ),
  ];
}

/** Pairs each text with the request next to it, both in the order of time. */
function inOrder<T>(
  texts: T[],
  requests: T[],
  when: (one: T) => number,
  requestLeadMs = SAME_FAILURE_MS,
  requestDelayMs = SAME_FAILURE_MS,
): [T, T][] {
  const pairs: [T, T][] = [];
  let next = 0;
  for (const text of texts) {
    const earliest = when(text) - requestLeadMs;
    while (next < requests.length && when(requests[next]) < earliest) {
      next += 1;
    }
    if (
      next < requests.length &&
      when(requests[next]) <= when(text) + requestDelayMs
    ) {
      pairs.push([text, requests[next]]);
      next += 1;
    }
  }
  return pairs;
}

/** Pairs the errors and the requests of one moment only where another pairing would say the same. */
function onlyPairs(moment: Failure[]): [Failure, Failure][] {
  return apart(moment, SAME_FAILURE_MS).flatMap(together => {
    const pairs = pairsOf(together);
    if (pairs) {
      return pairs;
    }
    // One request after the other still reads well, when each has its own error.
    const closer = apart(together, NEXT_TO_MS).map(pairsOf);
    return closer.every(found => found !== undefined) ? closer.flat() : [];
  });
}

/** In the order of time, a new part after each gap. */
function apart(failures: Failure[], gap: number): Failure[][] {
  const parts: Failure[][] = [];
  let before = -Infinity;
  for (const failure of [...failures].sort((a, b) => timeOf(a) - timeOf(b))) {
    const time = timeOf(failure);
    if (time - before > gap) {
      parts.push([]);
    }
    parts[parts.length - 1].push(failure);
    before = time;
  }
  return parts;
}

function pairsOf(together: Failure[]): [Failure, Failure][] | undefined {
  const said = together.filter(({ request }) => !request);
  const asked = together.filter(({ request }) => request);
  const oneText =
    new Set(said.map(({ told: [{ event }] }) => sayingOf(event))).size === 1;
  const oneRequest =
    new Set(asked.map(({ request }) => questionOf(request!))).size === 1;
  return (oneText && oneRequest) ||
    ((oneText || oneRequest) && said.length === asked.length)
    ? inOrder(said, asked, timeOf).filter(
        ([text, request]) => !namesAnother(text, request),
      )
    : undefined;
}

/** True when an error says that it belongs to another request, by its trace id or by what it names. */
function namesAnother(error: Failure, { told, request }: Failure): boolean {
  return (
    (error.told[0].event.traceId !== undefined &&
      told.some(line => line.event.traceId !== undefined)) ||
    areDifferent(questionNamedBy(error), request)
  );
}

/** The start of a text without what differs from one failure to the next. */
function shapeOf(text: string): string {
  return text
    .slice(0, 2 * MAX_SHAPE)
    .replace(IDENTIFIER, '#')
    .slice(0, MAX_SHAPE);
}

/** A text from its error on: loggers write long lines before it. Python writes the frames first. */
function fromError(text: string, errorType?: string): string {
  const traceback = text.search(/^Traceback \(/m);
  const start =
    traceback < 0 && errorType ? text.indexOf(`\n${errorType}`) + 1 : traceback;
  return text.slice(Math.max(start, 0));
}

function sayingOf({ errorType, message, stack }: LogEvent): string {
  const said = errorType && stack ? stack.split('\n', 1)[0] : message;
  return shapeOf(`${errorType ?? ''} ${said}`);
}

function kindOf({ told, request }: Failure): ProblemKind {
  if (told.some(({ kind }) => kind === 'did_not_start')) {
    return 'did_not_start';
  }
  if (
    request &&
    request.status >= 400 &&
    request.status < 500 &&
    told.some(({ event }) => event.errorStatus === request.status)
  ) {
    return 'refused_request';
  }
  if (told.some(({ kind, event }) => kind === 'app_error' && !event.server)) {
    return 'app_error';
  }
  if (told.some(({ event }) => event.authentication)) {
    return 'sign_in';
  }
  const kinds = new Set(told.map(({ kind }) => kind));
  // The status alone makes a proxy's line an app_error, so what it says comes first.
  return (
    PROBLEM_KINDS.find(kind => kind !== 'app_error' && kinds.has(kind)) ??
    'app_error'
  );
}

function addTo(
  problems: Map<string, Problem>,
  failure: Failure,
  ownCode: string[],
): void {
  const { told, request } = failure;
  const events = told.map(({ event }) => event);
  const kind = kindOf(failure);
  const cause = causeOf(events);
  const own = cause.server ? events.find(event => !event.server) : cause;
  const resource = ABOUT_THE_PIECE_BEHIND.has(kind)
    ? own?.resource
    : cause.resource;
  const text = describe(cause, ownCode);
  const named = questionNamedBy(failure);
  // The line of an error may name a call to another service, by its whole address.
  const route =
    request?.route ?? (named?.path.startsWith('/') ? named.route : undefined);
  const key = [
    kind,
    resource,
    cause.container,
    route,
    request?.status,
    cause.errorType,
    ...(cause.request
      ? []
      : [
          shapeOf(cause.message.replace(SPRING_START, '')),
          shapeOf(fromError(text, cause.errorType)),
        ]),
  ].join('|');
  const time = timeOf(failure);
  const known = problems.get(key);
  if (!known) {
    problems.set(key, {
      kind,
      ...(resource ? { resource } : {}),
      count: 1,
      first: time,
      last: time,
      ...(request ? { status: request.status } : {}),
      ...(route === undefined ? {} : { route }),
      text,
    });
    return;
  }
  known.count += 1;
  known.first = Math.min(known.first, time);
  if (time >= known.last) {
    known.last = time;
    known.text = text;
  }
}

/** True for a line of a request that also holds the error behind it. */
function tellsWhy({ level, errorType, message }: LogEvent): boolean {
  return (
    level === 'error' && errorType !== undefined && !GENERIC_ERROR.test(message)
  );
}

/** The event that says why, among the ones of one failure. */
function causeOf(events: LogEvent[]): LogEvent {
  const weight = (event: LogEvent) =>
    (event.level === 'error' ? 4 : 0) +
    (event.stack ? 2 : 0) +
    (event.server ? 0 : 1) -
    (GENERIC_ERROR.test(event.message) ? 5 : 0);
  return events.reduce((best, event) =>
    weight(event) > weight(best) ? event : best,
  );
}

function describe(event: LogEvent, ownCode: string[]): string {
  const facts = otherFacts(event).slice(0, MAX_FACTS);
  if (!event.stack) {
    return cut(
      event.message && !event.request
        ? `${event.message}${facts}`
        : shortText(event),
    );
  }
  const head =
    event.stack === event.text || event.stack.includes(event.message)
      ? ''
      : `${event.message}\n`;
  const stack = shortStack(event.stack, ownCode);
  return cut(`${head}${stack}${facts && `\n${facts.trim()}`}`);
}

/** Keeps what the error is and where the app's own code took part; counts the library frames. */
export function shortStack(stack: string, ownCode: string[]): string {
  const lines = stack.split('\n');
  const isFrame = (line: string) => /^\s+(?:at |File "|\.{3} )/.test(line);
  const isOwn = (line: string) =>
    ownCode.length > 0
      ? ownCode.some(part => line.includes(part))
      : !LIBRARY_FRAME.test(line);
  const anyOwn = lines.some(line => isFrame(line) && isOwn(line));
  const kept: string[] = [];
  let frames = 0;
  let skipped = 0;
  const closeGap = () => {
    if (skipped > 0) {
      kept.push(`    ... ${skipped} library frames`);
      skipped = 0;
    }
  };
  for (const line of lines) {
    if (!isFrame(line)) {
      closeGap();
      if (CLASS_LINE.test(line) || kept.length < 3) {
        kept.push(line.slice(0, 500));
        frames = 0;
      }
    } else if (frames < MAX_FRAMES && (anyOwn ? isOwn(line) : true)) {
      closeGap();
      kept.push(line.slice(0, 300));
      frames += 1;
    } else {
      skipped += 1;
    }
  }
  closeGap();
  return kept.join('\n');
}

function cut(text: string): string {
  return text.length <= MAX_TEXT ? text : `${text.slice(0, MAX_TEXT)} [cut]`;
}
