import { setImmediate } from 'node:timers/promises';
import { NETWORK_ADDRESS } from './config';
import { type LogLine, MAX_LINE_LENGTH } from './loki';
import {
  ADDRESS,
  type Found,
  nothingFound,
  type Redactor,
  USER,
} from './redact';

/** Lines of one stack trace arrive within this time of each other. */
const STACK_GAP_MS = 2_000;
/** Lines that only their time ties together were written at once. */
const SAME_WRITE_MS = 5;
/** The rest of a longer event is dropped. */
const MAX_EVENT_LINES = 400;
const MAX_EVENT_LENGTH = 64_000;
/** Longest text that the rules about what a line says run over. */
const MAX_SAID = 4_000;
const LONGEST_TURN_MS = 20;
/** The status that nginx and Caddy write when the person left before the answer. */
export const PERSON_LEFT = 499;
/** Who waits this long and leaves did not leave because they changed their mind. */
export const GAVE_UP_SECONDS = 10;

const CONTINUATION =
  /^(?:\s+at |\s+\.{3} \d+ |Caused by: |\s*Suppressed: |\s{2,}\S|\t)/;
const FRAME = /^\s+(?:at |\.{3} \d+ |File ")/;
const EXCEPTION_LINE =
  /^(?:[\w$]+\.)*[\w$]*(?:Exception|Error|Throwable)(?:\$\w+)?(?: \[\w+\])?(?::|$)/;
const LEVEL =
  'TRACE|DEBUG|INFO|NOTICE|WARN(?:ING)?|ERROR|FATAL|CRITICAL|SEVERE|PANIC';
/** The level that the writer gave a line of text. It stands before what the line says. */
const TEXT_LEVEL = new RegExp(
  String.raw`(?:^|\s)level="?(\w{1,20})|(?:^|[\s[(|])(${LEVEL})(?=[\s\]):|]|$)`,
);
const MAX_LEVEL_PLACE = 200;
/** What fails without a level. */
const TEXT_FAILURE =
  /^panic: |^Traceback \(|(?<![\w$])[\w$]{0,200}(?:Exception|Error)(?:\$\w{1,100})?(?: \[\w{1,100}\])?: /;
const TRACEBACK = /^Traceback \(/;
/** How loggers start a line: with the time or the level. */
const NEW_ENTRY =
  /^(?:\[?\d{4}[-/]\d\d[-/]\d\d|(?:TRACE|DEBUG|INFO|WARN(?:ING)?|ERROR|FATAL|CRITICAL)\b)/;
const CAUSE_LINE = /^\s*(?:Caused by|Suppressed): /;
/** Empty lines, and the stars around what Spring Boot says of a start that failed. */
const SPACER = /^\**\s*$/;
/** What is left of an error that was printed with its fields. */
const CLOSING = /^[\]})]*\s*$/;
/** Only a key that is printed line by line ends its line here. A visitor can write the words anywhere else. */
const KEY_BEGIN = /-----BEGIN [A-Z ]*PRIVATE KEY-----\s*$/;
const KEY_BODY =
  /^(?:[A-Za-z0-9+/=]{0,100}|(?:Proc-Type|DEK-Info): [\w,. -]{1,100}|-----END [A-Z ]*PRIVATE KEY-----)\s*$/;
const KEY_END = /^-----END /;
const MAX_METHOD = 20;
const MAX_PATH = 500;

/** A request of HTTP in a line, as servers write it: any other word of that line may be a visitor's. */
const HTTP_LINE = /"[A-Z_]{1,20} [^"\n]* HTTP\/\d/;
/** How an app starts its own line: with the date, the time or the level. A server starts with who called. */
const LOGGER_START = new RegExp(
  String.raw`^[[(]?(?:\d{4}[-/]\d\d[-/]\d\d|\d\d:\d\d:\d\d|(?:${LEVEL})\b|(?:time|ts|level)=)`,
);
const ADDRESS_IN_LINE = new RegExp(String.raw`(?<![\w.:])${NETWORK_ADDRESS}`);
/** What a message says was asked for. */
const ASKED_FOR =
  /\b(?:GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)[ :]{1,2}"?\/\S*/g;

const PROXY_TIME = String.raw`\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d`;
/**
 * How oauth2-proxy starts a line about a request: the address, which is empty
 * over a Unix socket, the request id, the user and the time. The caller chooses
 * the id, and both it and the user may hold spaces and dashes.
 */
const PROXY_START = String.raw`^\S* - ([^\n]*) \[${PROXY_TIME}\] `;
/** Outside a login proxy, only a line that starts so may be one of it. A collector may hide the address. */
const FROM_ADDRESS = new RegExp(`^(?:${NETWORK_ADDRESS})? - `);
const PROXY_ACCESS = new RegExp(
  String.raw`${PROXY_START}\S+ (\S+) \S+ "((?:[^"\\]|\\.)*)" HTTP\/[\d.]+ "((?:[^"\\]|\\.)*)" (\d{3}) \d+ (\d+(?:\.\d+)?)$`,
);
const PROXY_AUTHENTICATION = new RegExp(
  String.raw`${PROXY_START}\[Auth(Success|Failure|Error)\]`,
);
const PROXY_REQUEST = new RegExp(PROXY_START);
/** The dash that oauth2-proxy writes for a visitor who did not sign in. */
const NOBODY = /(?:^| - )-$/;
/** How oauth2-proxy starts a line of its own: the time and the place in its code. */
const PROXY_OWN = String.raw`^\[${PROXY_TIME}\] \[[\w.]+:\d+\] `;
const PROXY_HOUSEKEEPING = new RegExp(PROXY_OWN);
/**
 * oauth2-proxy writes two parameters of an address as they came, line breaks
 * included. So the text is a visitor's, and so are the lines that follow in the
 * same write, whatever they look like.
 */
const VISITOR_TEXT = new RegExp(
  String.raw`${PROXY_OWN}(?:Error while parsing OAuth2 callback|Invalid redirect [^:\n]+): `,
);
/**
 * What oauth2-proxy says before it quotes an address that a visitor sent, or
 * names the person who signed in. The rest is not shown.
 */
const BEFORE_PERSON = new RegExp(
  String.raw`${PROXY_OWN}(?:Rejecting invalid redirect |[^"\n]*\b[Uu]ser: )`,
);
/** A code that was used before, or an address that somebody made up. Whoever signs in again gets in. */
const STALE_SIGN_IN = new RegExp(
  String.raw`${PROXY_OWN}Error (?:redeeming code [^\n]*"invalid_grant"|while parsing OAuth2 state: )`,
);
const PROXY_FAILURE = new RegExp(`${PROXY_OWN}E(?:rror proxying|RROR:) `);
/** The name of a host. A level or a date, with which a logger starts its line, is none. */
const HOST = String.raw`(?!(?:${LEVEL}) |\d{4}-\d\d)(?=[\d.-]{0,60}[A-Za-z])[\w.-]{1,255}(?::\d{1,5})?`;
/**
 * The common and combined access formats of nginx, Apache and others. They start
 * with the address of the caller, and with the name of the site before it in
 * one of Apache. A person types the name after the dash. Without an address, a
 * name with a space may be the message of an app, so the line is not read.
 */
const COMMON_ACCESS = new RegExp(
  String.raw`^(?:(?:INFO:[\w.]{1,100}:|(?:${HOST}|${NETWORK_ADDRESS}) )?${NETWORK_ADDRESS}(?:, ?${NETWORK_ADDRESS}){0,20} - ([^\n]*)|(?:${HOST} )?(?:${HOST}|unix:|-) - (\S+)) (\[[^\]\n]{1,40}\] "((?:[^"\\\n]|\\.)*)" (\d{3}) (?:\d+|-)(?: "(?:[^"\\\n]|\\.)*" "([^"\n]*)")?[^]*)`,
);
const REQUEST_LINE = /^(\S+) (\S+) HTTP\/[\d.]+$/;
const KUBELET = /^kube-probe\//;
/** The error line of nginx. What the caller sent comes after `, client: `. */
const NGINX_ERROR =
  /^\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d \[(\w+)\] \d+#\d+: (?:\*\d+ )?/;
const CADDY_LOGGER = /^http\.log\./;

/** The fields in which a request logger writes what the caller sent, such as `req` and `http.request.headers`. */
const REQUEST_FIELD =
  /^(?:http|(?:http[._]?)?req(?:uest)?(?:[._].*)?|(?:raw|req(?:uest)?)?[._]?headers)$/i;
/** Fields that repeat on each line and say nothing about what happened. */
const FIXED_FIELDS = new Set([
  ...[
    'level',
    'levelname',
    'time',
    'ts',
    'timestamp',
    '@timestamp',
    'pid',
    'hostname',
  ],
  ...['trace_id', 'span_id', 'trace_flags', 'traceId', 'spanId'],
  ...['process', 'service', 'ecs', 'log', 'msg', 'message', 'err', 'error'],
  ...['req', 'res', 'responseTime', 'request', 'logger', 'stack', 'name'],
  'exc_info',
]);

/** Fields of an error that its text already shows. */
const ERROR_FIELDS = new Set(['message', 'stack', 'stack_trace']);

export type Level = 'error' | 'warn' | 'info' | 'unknown';

export interface Question {
  method: string;
  /** Without the part after the question mark. */
  path: string;
  /** The method and the path with its identifiers replaced, so that equal actions count together. */
  route: string;
}

export interface RequestOf extends Question {
  status: number;
  seconds?: number;
  /** Undefined when the line does not say who called. */
  signedIn?: boolean;
  /** The kubelet asked, to know whether the piece answers. */
  probe?: boolean;
}

export interface LogEvent
  extends Pick<LogLine, 'time' | 'resource' | 'container' | 'pod'> {
  /** Written by a proxy or a web server, and not by the code of the app. */
  server: boolean;
  /** The whole event, already masked. */
  text: string;
  /** The same for a JSON line, by field. */
  fields?: Record<string, unknown>;
  level: Level;
  message: string;
  /**
   * What the writer says, without the request, which a stranger shapes, and
   * without the frames of a stack, which name every library on the way. The
   * rules about words run over this and over nothing else. Not masked.
   */
  said: string;
  errorType?: string;
  /** The answer that the error itself asks for, such as 413. */
  errorStatus?: number;
  stack?: string;
  request?: RequestOf;
  /** The request that a line of the app names, also when it does not say how that one ended. */
  named?: Question;
  traceId?: string;
  authentication?: 'success' | 'failure';
  /** Next to a visitor's text, a line that may be theirs and may be a failure. It was not read. */
  doubtful?: boolean;
  /** The end of a line is missing, because the line was too long. */
  cut: boolean;
  found: Found;
}

/**
 * Joins the lines of one stack trace, masks them and reads the known formats.
 * A line whose container nobody knows is read as one of a login proxy, because
 * a visitor may have written it.
 */
export async function eventsOf(
  lines: LogLine[],
  redact: Redactor,
  proxyContainers: string[],
): Promise<LogEvent[]> {
  const letOthersRun = turns();
  const open = new Map<string, Group>();
  const groups: Group[] = [];
  const mayBeProxy = ({ container }: LogLine) =>
    container === undefined
      ? proxyContainers.length > 0
      : proxyContainers.includes(container);
  for (const line of lines) {
    const key = `${line.pod}/${line.container}`;
    const current = open.get(key);
    const isProxy = mayBeProxy(line);
    if (
      current &&
      (isProxy ? isRestOf(current, line) : continues(current, line))
    ) {
      current.last = line;
      current.inKey = opensKey(line.text, current.inKey);
      current.part = partOf(line.text) ?? current.part;
      current.doubtful ||= isProxy && mayBeFailure(line.text);
      if (
        current.lines.length < MAX_EVENT_LINES &&
        current.length + line.text.length <= MAX_EVENT_LENGTH
      ) {
        current.lines.push(line.text);
        current.length += line.text.length;
      }
    } else {
      const group: Group = {
        first: line,
        last: line,
        lines: [line.text],
        length: line.text.length,
        inKey: opensKey(line.text, false),
        part: partOf(line.text),
      };
      open.set(key, group);
      groups.push(group);
    }
    await letOthersRun();
  }
  const events: LogEvent[] = [];
  for (const group of groups) {
    events.push(eventOf(group, mayBeProxy(group.first), redact));
    await letOthersRun();
  }
  return events;
}

/** A long reading would stop the portal for everyone, so it pauses after each short turn. */
export function turns(): () => Promise<void> {
  let start = performance.now();
  return async () => {
    if (performance.now() - start > LONGEST_TURN_MS) {
      await setImmediate();
      start = performance.now();
    }
  };
}

interface Group {
  first: LogLine;
  last: LogLine;
  lines: string[];
  length: number;
  /** Inside a private key that is printed line by line. */
  inKey: boolean;
  /** What came last: the name of an error and its message, or the frames of a stack. */
  part?: 'error' | 'frames';
  doubtful?: boolean;
}

function continues(group: Group, line: LogLine): boolean {
  const { first, last, inKey } = group;
  if (line.time - last.time > STACK_GAP_MS || first.text.startsWith('{')) {
    return false;
  }
  if (CONTINUATION.test(line.text) || (inKey && KEY_BODY.test(line.text))) {
    return true;
  }
  if (line.time - last.time > SAME_WRITE_MS || line.text.startsWith('{')) {
    return false;
  }
  const named = EXCEPTION_LINE.test(line.text);
  if (group.part === 'error') {
    // A message may take several lines before the first frame.
    return !named && !HTTP_LINE.test(line.text) && !NEW_ENTRY.test(line.text);
  }
  if (group.part === 'frames') {
    // Python names the error after the frames. Anywhere else it is another error.
    return named
      ? group.lines.some(text => TRACEBACK.test(text))
      : CLOSING.test(line.text);
  }
  // Some frameworks leave an empty line between what they say and the stack.
  return (
    (named || SPACER.test(line.text) || TRACEBACK.test(line.text)) &&
    (['error', 'warn'].includes(levelOfText(first.text)) ||
      CONTINUATION.test(last.text))
  );
}

/**
 * In the log of a login proxy, a line in no known format is what a visitor
 * sent. It never joins a line of the proxy, which would then say something else.
 */
function isRestOf({ first, last }: Group, line: LogLine): boolean {
  return (
    line.time - last.time <= SAME_WRITE_MS &&
    (VISITOR_TEXT.test(first.text) ||
      !(isOfProxy(first.text) || isOfProxy(line.text)))
  );
}

function isOfProxy(text: string): boolean {
  return (
    PROXY_REQUEST.test(text) ||
    PROXY_HOUSEKEEPING.test(text) ||
    PROXY_ACCESS.test(text)
  );
}

function mayBeFailure(text: string): boolean {
  const access = text.match(PROXY_ACCESS);
  if (!access) {
    return PROXY_FAILURE.test(text);
  }
  const [status, seconds] = access.slice(5).map(Number);
  return (
    !NOBODY.test(access[1]) ||
    status >= 500 ||
    (status === PERSON_LEFT && seconds >= GAVE_UP_SECONDS)
  );
}

function partOf(text: string): Group['part'] {
  if (FRAME.test(text)) {
    return 'frames';
  }
  return EXCEPTION_LINE.test(text) ||
    CAUSE_LINE.test(text) ||
    text.startsWith('***')
    ? 'error'
    : undefined;
}

function opensKey(text: string, inKey: boolean): boolean {
  return inKey
    ? !KEY_END.test(text)
    : KEY_BEGIN.test(text) && !KEY_END.test(text);
}

type Parsed = Pick<LogEvent, 'text' | 'level' | 'message'> & Partial<LogEvent>;

/**
 * Reads the raw line first and masks its parts afterwards. The other way
 * round, a value that a stranger picks could make the line unreadable.
 */
function eventOf(group: Group, isProxy: boolean, redact: Redactor): LogEvent {
  const raw = group.lines.join('\n');
  const { time, resource, container, pod } = group.first;
  const found = nothingFound();
  const parsed = isProxy
    ? readProxy(raw, redact, found) ??
      readServer(raw, redact, found, true) ??
      ofVisitor(raw, redact, found)
    : readJson(raw, redact, found) ??
      (FROM_ADDRESS.test(raw) ? readProxy(raw, redact, found) : undefined) ??
      readAccess(raw, redact, found) ??
      readServer(raw, redact, found, FROM_ADDRESS.test(raw)) ??
      readText(raw, redact, found);
  return {
    time,
    resource,
    container,
    pod,
    server: false,
    said: '',
    found,
    doubtful: group.doubtful,
    cut: group.lines.some(isCut),
    ...parsed,
  };
}

function readJson(
  raw: string,
  redact: Redactor,
  found: Found,
): Parsed | undefined {
  const written = raw.startsWith('{') ? parsedJson(raw) : undefined;
  if (!written) {
    return undefined;
  }
  const typed = nothingFound();
  const body: Record<string, unknown> = Object.fromEntries(
    Object.entries(written).flatMap(([key, value]) =>
      Object.entries(
        redact.value(
          { [key]: value },
          REQUEST_FIELD.test(key) ? typed : found,
        ) as object,
      ),
    ),
  );
  found.secrets += typed.secrets;
  found.personal += typed.personal;

  const unmasked = factsOf(written);
  const { logger, ...facts } = factsOf(body);
  return {
    ...facts,
    ...requestOf(body),
    text: JSON.stringify(body),
    fields: body,
    server: CADDY_LOGGER.test(unmasked.logger ?? ''),
    said: saidOf(unmasked),
  };
}

/** Reads a JSON line, and one that was cut in the middle of a text, as a long stack is. */
function parsedJson(raw: string): Record<string, unknown> | undefined {
  try {
    return JSON.parse(raw);
  } catch {
    try {
      return JSON.parse(closed(raw));
    } catch {
      return undefined;
    }
  }
}

function closed(raw: string): string {
  const open: string[] = [];
  let inText = false;
  let end = raw.length;
  for (let index = 0; index < raw.length; index++) {
    const letter = raw[index];
    if (inText) {
      if (letter === '\\') {
        const size = raw[index + 1] === 'u' ? 6 : 2;
        if (index + size > raw.length) {
          end = index;
          break;
        }
        index += size - 1;
      } else if (letter === '"') {
        inText = false;
      }
    } else if (letter === '"') {
      inText = true;
    } else if (letter === '{') {
      open.push('}');
    } else if (letter === '[') {
      open.push(']');
    } else if (letter === '}' || letter === ']') {
      open.pop();
    }
  }
  return `${raw.slice(0, end)}${inText ? '"' : ''}${open.reverse().join('')}`;
}

type Facts = Pick<
  LogEvent,
  'level' | 'message' | 'errorType' | 'errorStatus' | 'stack' | 'traceId'
> & { logger?: string };

function factsOf(body: Record<string, unknown>): Facts {
  const at = (path: string) => fieldAt(body, path);
  const error = at('err') ?? at('error') ?? at('exception');
  const errorField = (name: string) =>
    textAt(fieldAt(error, name)) ?? textAt(body[`error.${name}`]);
  const message = textAt(at('msg')) ?? textAt(at('message')) ?? '';
  const errorMessage =
    errorField('message') ?? (typeof error === 'string' ? error : undefined);
  const stack =
    errorField('stack') ??
    errorField('stack_trace') ??
    textAt(at('stack') ?? at('exc_info'));
  const level = levelOf(
    at('level') ?? at('log.level') ?? at('severity') ?? at('levelname'),
  );
  const status = fieldAt(error, 'status') ?? fieldAt(error, 'statusCode');
  return {
    level: level === 'unknown' && stack ? 'error' : level,
    message: message.includes(errorMessage ?? '')
      ? message
      : [message, errorMessage].filter(Boolean).join(': '),
    logger: textAt(at('logger') ?? at('log.logger')),
    errorType:
      errorField('type') ??
      errorField('name') ??
      (stack ? textAt(at('name')) : undefined),
    errorStatus: typeof status === 'number' ? status : undefined,
    stack,
    traceId: textAt(at('trace_id') ?? at('traceId') ?? at('trace.id')),
  };
}

function saidOf({ message, logger, errorType, stack }: Facts): string {
  return [ownWords(message), logger, errorType, stack && withoutFrames(stack)]
    .filter(Boolean)
    .join('\n')
    .slice(0, MAX_SAID);
}

/**
 * A line without what a visitor asked for, so that no rule about words runs
 * over it. In a line that holds a request, only what an app wrote before the
 * request and before the address of the caller is its own. A line that was cut
 * no longer shows whether it held one.
 */
function ownWords(line: string): string {
  if (isCut(line)) {
    return '';
  }
  const request = line.search(HTTP_LINE);
  if (request >= 0 && !LOGGER_START.test(line) && !EXCEPTION_LINE.test(line)) {
    return '';
  }
  const own =
    request < 0
      ? line
      : line.slice(0, Math.min(request, MAX_SAID)).split(ADDRESS_IN_LINE, 1)[0];
  return own.replace(ASKED_FOR, '');
}

function isCut(line: string): boolean {
  return line.length >= MAX_LINE_LENGTH;
}

function withoutFrames(text: string): string {
  return text
    .split('\n')
    .filter(line => !FRAME.test(line))
    .join('\n');
}

function requestOf(
  body: Record<string, unknown>,
): Pick<LogEvent, 'named' | 'request'> {
  const at = (path: string) => fieldAt(body, path);
  const method = textAt(
    at('req.method') ?? at('request.method') ?? at('http.request.method'),
  );
  const path = textAt(
    at('req.url') ?? at('request.uri') ?? at('request.url') ?? at('url.path'),
  );
  const status = Number(
    at('res.statusCode') ??
      at('status') ??
      at('response.status') ??
      at('http.response.status_code'),
  );
  const agent = String(
    at('req.headers.user-agent') ?? at('request.headers.User-Agent'),
  );
  if (!method || !path) {
    return {};
  }
  const named = asked(method, path);
  if (!Number.isInteger(status) || status < 100) {
    return { named };
  }
  const milliseconds = at('responseTime');
  const seconds = at('duration');
  let took: number | undefined;
  if (typeof milliseconds === 'number') {
    took = milliseconds / 1000;
  } else if (typeof seconds === 'number') {
    took = seconds;
  }
  return {
    named,
    request: {
      ...named,
      status,
      seconds: took,
      probe: KUBELET.test(agent),
    },
  };
}

/** An access line of oauth2-proxy. */
function readProxy(
  raw: string,
  redact: Redactor,
  found: Found,
): Parsed | undefined {
  const line = raw.match(PROXY_ACCESS);
  if (!line) {
    return undefined;
  }
  const [, caller, method, path, agent, status, seconds] = line;
  const signedIn = !NOBODY.test(caller);
  return accessOf(signedIn, redact, found, clean => {
    const request = {
      ...asked(method, clean(path)),
      status: Number(status),
      seconds: Number(seconds),
      signedIn,
      probe: KUBELET.test(agent),
    };
    return {
      request,
      text: `${ADDRESS} - ${someone(signedIn)} ${request.method} "${
        request.path
      }" ${status} ${seconds}s "${clean(agent)}"`,
    };
  });
}

/** An access line in the common format of web servers. */
function readAccess(
  raw: string,
  redact: Redactor,
  found: Found,
): Parsed | undefined {
  const line = raw.match(COMMON_ACCESS);
  if (!line) {
    return undefined;
  }
  const [, typed, name, rest, asking, status, agent = ''] = line;
  const [, method, path] = asking.match(REQUEST_LINE) ?? [];
  const signedIn = (typed ?? name) !== '-';
  return accessOf(signedIn, redact, found, clean => ({
    ...(method
      ? {
          request: {
            ...asked(method, clean(path)),
            status: Number(status),
            probe: KUBELET.test(agent),
          },
        }
      : {}),
    text: `${ADDRESS} - ${someone(signedIn)} ${clean(rest)}`,
  }));
}

/** Whether somebody signed in, and not who: a name may be no e-mail address. */
function someone(signedIn: boolean): string {
  return signedIn ? USER : '-';
}

function accessOf(
  signedIn: boolean,
  redact: Redactor,
  found: Found,
  read: (clean: (text: string) => string) => Pick<LogEvent, 'text' | 'request'>,
): Parsed {
  const typed = nothingFound();
  const line = read(text => redact.text(text, typed));
  found.secrets += typed.secrets;
  const addressAndUser = signedIn ? 2 : 1;
  found.personal += typed.personal + addressAndUser;
  return { ...line, server: true, level: 'info', message: '' };
}

/** A caller chooses both, so neither may fill the answer. */
function asked(method: string, path: string): Question {
  const verb = method.slice(0, MAX_METHOD);
  const end = path.search(/[?#]/);
  const place = path.slice(0, end < 0 ? MAX_PATH : Math.min(end, MAX_PATH));
  return { method: verb, path: place, route: `${verb} ${routeOf(place)}` };
}

/** What a visitor sent to a login proxy and it wrote as it came. No rule about words runs over it. */
function ofVisitor(raw: string, redact: Redactor, found: Found): Parsed {
  const typed = nothingFound();
  const read = readJson(raw, redact, typed) ?? readAccess(raw, redact, typed);
  const text = read?.text ?? redact.text(raw, typed);
  found.secrets += typed.secrets;
  found.personal += typed.personal;
  return { text, server: true, level: 'info', message: text };
}

/** The other lines of a login proxy or a web server. A visitor can cause any of them. */
function readServer(
  raw: string,
  redact: Redactor,
  found: Found,
  mayBeProxy: boolean,
): Parsed | undefined {
  const typed = nothingFound();
  const line = (
    rest: Omit<Parsed, 'text' | 'message'>,
    shown = raw,
  ): Parsed => {
    const text = redact.text(shown, typed);
    found.secrets += typed.secrets;
    found.personal += typed.personal;
    return { server: true, ...rest, text, message: text };
  };
  const authentication = mayBeProxy && raw.match(PROXY_AUTHENTICATION)?.[2];
  if (authentication) {
    // The rest of the line says who the person is.
    return authentication === 'Success'
      ? line({ level: 'info', authentication: 'success' }, 'signed in')
      : line({ level: 'warn', authentication: 'failure' }, 'sign-in failed');
  }
  if (mayBeProxy && PROXY_REQUEST.test(raw)) {
    return line(
      { level: 'unknown' },
      raw.replace(
        PROXY_REQUEST,
        (_start, caller) => `${ADDRESS} - ${someone(!NOBODY.test(caller))} `,
      ),
    );
  }
  if (PROXY_HOUSEKEEPING.test(raw)) {
    if (STALE_SIGN_IN.test(raw)) {
      return line({ level: 'warn', authentication: 'failure' });
    }
    const [written = raw] = raw.match(VISITOR_TEXT) ?? [];
    const [shown = written] = written.match(BEFORE_PERSON) ?? [];
    return line({ level: 'info', said: beforeQuote(written) }, shown);
  }
  const nginx = raw.match(NGINX_ERROR);
  if (nginx) {
    return line({
      level: levelOf(nginx[1]),
      said: beforeQuote(raw.split(', client: ', 1)[0]),
    });
  }
  return undefined;
}

/** Servers put quotes around what a visitor asked for, and a path may hold a quote. */
function beforeQuote(line: string): string {
  return line.split('"', 1)[0].slice(0, MAX_SAID);
}

function levelOfText(line: string): Level {
  const words = ownWords(line);
  const written = words.slice(0, MAX_LEVEL_PLACE).match(TEXT_LEVEL);
  if (written) {
    return levelOf(written[1] ?? written[2]);
  }
  return TEXT_FAILURE.test(words) || EXCEPTION_LINE.test(words)
    ? 'error'
    : 'unknown';
}

function readText(raw: string, redact: Redactor, found: Found): Parsed {
  const text = redact.text(raw, found);
  const [first, ...rest] = raw.split('\n');
  const thrown = raw.match(
    /(?:^|\n)((?:[\w$]+\.)*[\w$]*(?:Exception|Error)(?:\$\w+)?)(?: \[\w+\])?:/,
  );
  const stacked =
    rest.length > 0 && Boolean(thrown || rest.some(line => FRAME.test(line)));
  let level = stacked ? 'error' : levelOfText(first);
  if (FRAME.test(first)) {
    // The rest of a stack whose first line was not read says nothing by itself.
    level = 'info';
  }
  return {
    text,
    level,
    message: stacked ? text.split('\n', 1)[0] : text,
    said: [ownWords(first), withoutFrames(rest.join('\n'))]
      .join('\n')
      .slice(0, MAX_SAID),
    ...(stacked ? { stack: text } : {}),
    ...(thrown ? { errorType: thrown[1] } : {}),
  };
}

/** Reads `a.b` nested or written as one dotted key. */
function fieldAt(value: unknown, path: string): unknown {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const body = value as Record<string, unknown>;
  if (Object.hasOwn(body, path)) {
    return body[path];
  }
  const dot = path.indexOf('.');
  const outer = path.slice(0, dot);
  return dot < 0 || !Object.hasOwn(body, outer)
    ? undefined
    : fieldAt(body[outer], path.slice(dot + 1));
}

function textAt(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}

function levelOf(value: unknown): Level {
  if (typeof value === 'number') {
    if (value >= 50) {
      return 'error';
    }
    return value >= 40 ? 'warn' : 'info';
  }
  const name =
    typeof value === 'string' ? value.toLocaleLowerCase('en-US') : '';
  if (
    /^(?:error|err|fatal|critical|crit|panic|severe|emerg|alert)$/.test(name)
  ) {
    return 'error';
  }
  if (/^warn(?:ing)?$/.test(name)) {
    return 'warn';
  }
  return name ? 'info' : 'unknown';
}

/** One short line for an event: what the app said, without the fields that repeat on every line. */
export function shortText(event: LogEvent): string {
  const { request, message } = event;
  if (request) {
    const took =
      request.seconds === undefined ? '' : ` ${request.seconds.toFixed(2)}s`;
    return `${request.method} ${request.path} ${request.status}${took}${
      message && ` ${message}`
    }`;
  }
  if (!event.fields) {
    return event.text;
  }
  const level = event.level === 'unknown' ? '' : `${event.level}: `;
  return `${level}${message}${otherFacts(event)}`;
}

/** The fields that say something of their own, the ones of the error included. */
export function otherFacts({ fields = {}, stack = '' }: LogEvent): string {
  const error = fields.err ?? fields.error;
  const rest = [
    ...Object.entries(typeof error === 'object' && error ? error : {}).filter(
      ([key, value]) =>
        !ERROR_FIELDS.has(key) &&
        value !== 'Object' &&
        value !== 500 &&
        !(key === 'type' && stack.includes(String(value))),
    ),
    ...Object.entries(fields).filter(
      ([key]) => !FIXED_FIELDS.has(key.split('.')[0]),
    ),
  ];
  return rest.length ? ` ${JSON.stringify(Object.fromEntries(rest))}` : '';
}

function routeOf(path: string): string {
  return path
    .split('/')
    .map(segment =>
      /^\d+$/.test(segment) ||
      /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(segment) ||
      /^[0-9a-f]{16,}$/i.test(segment) ||
      (segment.length >= 20 && /\d/.test(segment) && !/[.]/.test(segment))
        ? ':id'
        : segment,
    )
    .join('/')
    .slice(0, 200);
}
