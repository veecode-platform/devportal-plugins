import type { BackstageCredentials } from '@backstage/backend-plugin-api';
import { ConflictError } from '@backstage/errors';
import { pieceName, type ReadableApp } from './access';
import { withAppName } from './config';
import { coverageOf, type Coverage, type Runs, stepFor } from './coverage';
import type { AppLogsDependencies } from './dependencies';
import { eventsOf, type LogEvent, shortText } from './events';
import { type CountSeries, type LogLine, LokiRefusal } from './loki';
import { nextStepOf } from './nextStep';
import {
  problemPatterns,
  type Problem,
  REFUSED_VISITOR,
  sortEvents,
} from './problems';
import { createRedactor } from './redact';
import { isRead, summarize } from './requests';
import {
  MAX_PIECES_READ,
  type PieceState,
  type PieceStatus,
  readPieces,
} from './state';
import {
  exactTime,
  localTime,
  offPeriods,
  type Window,
  windowOf,
} from './window';

const MAX_LINES = 2_000;
const MAX_PROBLEM_LINES = 1_000;
const MAX_PROBLEMS = 8;
const MAX_SILENCES = 50;
const MAX_SHOWN = 30;
const MAX_SHOWN_OF_EVERYTHING = 100;
const MAX_SHOWN_LENGTH = 1_000;
/** Characters of log text in one answer: problems first, then lines. */
const TEXT_BUDGET = 18_000;
const MAX_CACHED = 100;
const PAST_MS = 5 * 60_000;
/** An app that the schedule turns on needs a few minutes to answer. */
const TURNING_ON_MS = 10 * 60_000;

export interface AppLogsInput {
  app: string;
  since?: string;
  until?: string;
  search?: string;
  everything?: boolean;
}

export type AppLogsAnswer = Awaited<ReturnType<typeof assemble>>;

export class AppLogsReader {
  private readonly cache = new Map<
    string,
    { until: number; answer: AppLogsAnswer }
  >();
  private readonly reading = new Set<string>();

  constructor(private readonly deps: AppLogsDependencies) {}

  /** Reads the logs of an app that the caller was already allowed to read. */
  async read(
    app: ReadableApp,
    input: AppLogsInput,
    credentials: BackstageCredentials,
  ): Promise<AppLogsAnswer> {
    const { settings, now } = this.deps;
    const window = windowOf(input, settings, now());
    const key = JSON.stringify([
      app.reader,
      app.appRef,
      input.since,
      input.until,
      input.search,
      input.everything ?? false,
    ]);
    const cached = this.cache.get(key);
    if (cached && cached.until > now()) {
      return cached.answer;
    }
    if (this.reading.has(app.reader)) {
      throw new ConflictError(
        'A reading for this person is still running. Wait for its answer, then call again: one app at a time.',
      );
    }
    this.reading.add(app.reader);
    try {
      const answer = await this.readNow(app, input, window, credentials);
      if (answer.logsRead) {
        this.remember(key, answer);
      }
      return answer;
    } finally {
      this.reading.delete(app.reader);
    }
  }

  private remember(key: string, answer: AppLogsAnswer): void {
    const { settings, now } = this.deps;
    this.cache.delete(key);
    if (this.cache.size >= MAX_CACHED) {
      this.cache.delete(this.cache.keys().next().value!);
    }
    this.cache.set(key, {
      until: now() + settings.cacheSeconds * 1000,
      answer,
    });
  }

  private async readNow(
    app: ReadableApp,
    input: AppLogsInput,
    window: Window,
    credentials: BackstageCredentials,
  ): Promise<AppLogsAnswer> {
    const { settings, logger, now } = this.deps;
    if (app.fromElsewhere > 0) {
      logger.warn(
        `${app.fromElsewhere} of the Components that are part of ${app.appRef} are not taken for its pieces, because the catalog read them from another address than the one of appLogs.app.location.`,
      );
    }
    const [pieces, logs] = await Promise.all([
      readPieces(
        this.deps,
        app.pieces,
        settings.app.kubernetesNamespace &&
          withAppName(settings.app.kubernetesNamespace, app.name),
        credentials,
      ),
      this.readLogs(app.name, input, window),
    ]);
    return assemble({
      app,
      input,
      window,
      pieces,
      logs,
      settings,
      now: now(),
    });
  }

  private async readLogs(
    app: string,
    input: AppLogsInput,
    window: Window,
  ): Promise<Logs | undefined> {
    const { loki, settings } = this.deps;
    const none = input.everything ? [] : settings.healthChecks;
    const stepSeconds = stepFor(window);
    const newest = await this.tryRead(app, () =>
      loki.lines({
        app,
        period: window,
        limit: MAX_LINES,
        none,
        text: input.search,
      }),
    );
    if (!newest) {
      return undefined;
    }
    const { wholeFrom } = newest;
    const recent = newest.lines.filter(({ time }) => time >= (wholeFrom ?? 0));
    const failures =
      wholeFrom === undefined || input.search
        ? { lines: [], wholeFrom }
        : await this.tryRead(app, () =>
            loki.lines({
              app,
              // The first millisecond once more: more lines may share it.
              period: { from: window.from, to: wholeFrom + 1 },
              limit: MAX_PROBLEM_LINES,
              any: problemPatterns(settings),
              none: [...none, REFUSED_VISITOR],
            }),
          );
    const healthChecks = input.search
      ? undefined
      : await this.tryRead(app, () =>
          loki.counts(app, window, stepSeconds, settings.healthChecks),
        );
    return {
      lines: [...onlyIn(failures?.lines ?? [], recent), ...recent],
      newestFrom: wholeFrom,
      problemsIncomplete: !failures || failures.wholeFrom !== undefined,
      healthChecks,
      stepSeconds,
    };
  }

  /** One query. When it fails, the others may still have something to say. */
  private async tryRead<T>(
    app: string,
    read: () => Promise<T>,
  ): Promise<T | undefined> {
    try {
      return await read();
    } catch (error) {
      this.deps.logger.error(
        `The logs of ${app} could not be read: ${
          error instanceof Error ? error.message : 'unknown error'
        }${
          error instanceof LokiRefusal && error.status === 400
            ? '. Loki does not accept the query: a regular expression or a label of appLogs is not valid there, the query passes a limit of Loki such as max_entries_limit_per_query, or Loki is older than 3.0'
            : ''
        }`,
      );
      return undefined;
    }
  }
}

interface Logs {
  lines: LogLine[];
  /** Set when there were more lines than one reading takes: before this time, only problems were looked for. */
  newestFrom?: number;
  problemsIncomplete: boolean;
  /** Health checks per container and step, unless they were not read. */
  healthChecks?: CountSeries[];
  stepSeconds: number;
}

/** The older lines, without the ones that the newer reading has too. */
function onlyIn(older: LogLine[], newer: LogLine[]): LogLine[] {
  const edge = newer[0]?.time;
  const keyOf = (line: LogLine) => `${line.pod}|${line.container}|${line.text}`;
  const atEdge = new Set(newer.filter(line => line.time === edge).map(keyOf));
  return older.filter(line => line.time !== edge || !atEdge.has(keyOf(line)));
}

async function assemble(options: {
  app: ReadableApp;
  input: AppLogsInput;
  window: Window;
  pieces: PieceStatus[];
  logs: Logs | undefined;
  settings: AppLogsDependencies['settings'];
  now: number;
}) {
  const { app, input, window, pieces, logs, settings, now } = options;
  const at = (time: number) => localTime(time, settings.timeZone);
  const events = await eventsOf(
    logs?.lines ?? [],
    createRedactor(settings),
    settings.app.proxyContainers,
  );
  const sorted = await sortEvents(events, settings);
  const newestFrom = logs?.newestFrom ?? window.from;
  const requests = summarize(sorted, newestFrom, settings.slowRequestSeconds);
  const off = offPeriods(settings.schedule, settings.timeZone, window);
  const inPiece = <T>(resource: string | undefined, rest: T) =>
    resource === undefined
      ? []
      : [{ piece: pieceName(resource, app.name), ...rest }];
  const coverage: Coverage = logs
    ? coverageOf({
        pieces: app.pieces.map(({ name }) => name),
        series: (logs.healthChecks ?? []).flatMap(({ resource, points }) =>
          inPiece(resource, { points }),
        ),
        seen: events.flatMap(({ resource, time }) =>
          inPiece(resource, { time }),
        ),
        stepSeconds: logs.stepSeconds,
        off,
        runs: runsOf(pieces),
      })
    : { silences: [], withoutRhythm: [] };
  // The app takes a while to come back, so its first minutes still count as off.
  const offNow =
    offPeriods(settings.schedule, settings.timeZone, {
      from: now - TURNING_ON_MS,
      to: now + 1,
    }).length > 0;
  const stateNow = stateOf(pieces);
  const pieceUnknown = events.some(({ resource }) => resource === undefined);
  // Without a container, a line of the app may be one that a visitor wrote.
  const containerUnknown =
    settings.app.proxyContainers.length > 0 &&
    events.some(({ container }) => container === undefined);
  const pieceOf = ({ resource }: Problem) => {
    if (resource) {
      return pieceName(resource, app.name);
    }
    return app.pieces.length === 1 && !pieceUnknown
      ? app.pieces[0].name
      : undefined;
  };
  const isOld = (problem: Problem) => {
    const name = pieceOf(problem);
    const about = pieces.filter(({ piece }) => !name || piece === name);
    return (
      about.length > 0 &&
      about.every(
        ({ versionSince = 0, olderVersionAnswers }) =>
          !olderVersionAnswers && problem.last < versionSince,
      )
    );
  };
  const problems = sorted.problems.slice(0, MAX_PROBLEMS);
  const toFix = problems.filter(problem =>
    ['app_error', 'did_not_start'].includes(problem.kind),
  );
  const toShow = input.everything
    ? events
    : sorted.activity.filter(event => !isRead(event));
  const shown = shownLines({
    candidates: toShow.filter(({ time }) => time >= newestFrom),
    everything: input.everything ?? false,
    app: app.name,
    at,
    budget:
      TEXT_BUDGET -
      problems.reduce((sum, problem) => sum + problem.text.length, 0),
  });
  const lastRefused = sorted.refusedWrites.at(-1);
  // The first millisecond that was read may have more lines, so it is read again.
  const readUntil =
    logs?.newestFrom && Math.min(logs.newestFrom + 1, window.to - 1);
  const olderUntil = shown.olderUntil ?? readUntil;
  const healthChecks =
    logs?.healthChecks?.length && !input.everything
      ? logs.healthChecks
          .flatMap(({ points }) => points)
          .reduce((sum, { count }) => sum + count, 0)
      : undefined;
  const noLines =
    logs !== undefined &&
    input.search === undefined &&
    events.length === 0 &&
    !healthChecks;
  const healthChecksCounted = logs?.healthChecks !== undefined;
  // With everything, the lines that were read hold the health checks too.
  const healthChecksUnknown = !healthChecksCounted && !input.everything;
  const past = now - window.to > PAST_MS;
  // A visitor's text in the log of a proxy may hide a real line next to it.
  const doubtful = events.some(event => event.doubtful);

  return {
    app: app.appRef,
    stateNow,
    pieces: pieces
      .slice(0, MAX_PIECES_READ)
      .map(({ publishedAt: _, clusterUnknown: _reason, ...piece }) => ({
        ...piece,
        startedAt:
          piece.startedAt === undefined ? undefined : at(piece.startedAt),
        lastStop: piece.lastStop && {
          ...piece.lastStop,
          at: at(piece.lastStop.at),
        },
        versionSince:
          piece.versionSince === undefined ? undefined : at(piece.versionSince),
      })),
    window: { from: at(window.from), to: at(window.to) },
    logsRead: logs !== undefined,
    problems: problems.map(problem => ({
      kind: problem.kind,
      piece: pieceOf(problem),
      count: problem.count,
      first: at(problem.first),
      last: at(problem.last),
      ...(problem.status ? { status: problem.status } : {}),
      ...(problem.route ? { untrustedRoute: problem.route } : {}),
      ...(isOld(problem) ? { beforeCurrentVersion: true } : {}),
      untrustedText: problem.text,
    })),
    otherProblems: sorted.problems.length - problems.length,
    problemsIncomplete:
      doubtful ||
      containerUnknown ||
      sorted.tooLong ||
      (logs?.problemsIncomplete ?? false),
    requests: {
      total: requests.total,
      ...(logs?.newestFrom ? { since: at(logs.newestFrom) } : {}),
      slow: requests.slow,
      routes: requests.routes.map(
        ({ route, last, slowestSeconds, ...rest }) => ({
          untrustedRoute: route,
          ...rest,
          last: at(last),
          ...(slowestSeconds === undefined ? {} : { slowestSeconds }),
        }),
      ),
      otherRoutes: requests.otherRoutes,
      ...(lastRefused
        ? {
            savesRefusedWithoutSignIn: {
              count: sorted.refusedWrites.length,
              last: at(lastRefused.time),
            },
          }
        : {}),
    },
    untrustedLines: shown.lines,
    ...(olderUntil === undefined
      ? {}
      : { olderUntil: exactTime(olderUntil, settings.timeZone) }),
    leftOut: {
      ...(healthChecks === undefined ? {} : { healthChecks }),
      visitorsWithoutSignIn: sorted.visitors,
      knownNoise: sorted.noise,
    },
    silences: coverage.silences
      .slice(-MAX_SILENCES)
      .map(({ from, to, ...rest }) => ({
        from: at(from),
        to: at(to),
        ...rest,
      })),
    otherSilences: Math.max(0, coverage.silences.length - MAX_SILENCES),
    hidden: {
      secrets: countIn(events, event => event.found.secrets),
      personal: countIn(events, event => event.found.personal),
    },
    nextStep: nextStepOf({
      settings,
      logsRead: logs !== undefined,
      stateNow,
      offBySchedule: offNow,
      pieces,
      fromElsewhere: app.fromElsewhere,
      past,
      stoppedInWindow: pieces.filter(
        ({ lastStop }) =>
          lastStop && lastStop.at >= window.from && lastStop.at <= window.to,
      ),
      offWholeWindow:
        noLines &&
        !healthChecksUnknown &&
        (past || stateNow === 'off') &&
        off.length === 1 &&
        off[0].from <= window.from &&
        off[0].to >= window.to,
      searched: input.search !== undefined,
      linesFound: events.length,
      noLines,
      healthChecksCounted,
      healthChecksUnknown,
      noRequests:
        requests.total === 0 &&
        sorted.refusedWrites.length === 0 &&
        !sorted.activity.some(event => event.authentication),
      savesRefused: sorted.refusedWrites.length > 0,
      problems,
      withoutPiece: problems.some(problem => !pieceOf(problem)),
      pieceUnknown,
      containerUnknown,
      onlyBeforeCurrentVersion: toFix.length > 0 && toFix.every(isOld),
      otherProblems: sorted.problems.length > problems.length,
      doubtful,
      tooLong: sorted.tooLong,
      problemsIncomplete: logs?.problemsIncomplete ?? false,
      onlyNewestRead: logs?.newestFrom !== undefined,
      slowRequests: requests.slow,
      silences: coverage.silences,
      withoutRhythm: input.search === undefined ? coverage.withoutRhythm : [],
      judged: app.pieces.length > coverage.withoutRhythm.length,
      secretsFromApp: countIn(events, event =>
        event.server ? 0 : event.found.leaks,
      ),
      windowCut: window.cut,
    }),
  };
}

function runsOf(states: PieceStatus[]): Runs {
  const runs: Runs = { runningSince: new Map(), publishedAt: new Map() };
  const allKnown = states.every(({ publishedAt }) => publishedAt !== undefined);
  for (const { piece, startedAt, publishedAt } of states) {
    if (startedAt !== undefined) {
      runs.runningSince.set(piece, startedAt);
    }
    if (allKnown && publishedAt !== undefined) {
      runs.publishedAt.set(piece, publishedAt);
    }
  }
  return runs;
}

/** The state of the app is the one of its worst piece. */
function stateOf(pieces: PieceStatus[]): PieceState {
  const states = pieces.map(piece => piece.state);
  if (states.length === 0 || states.includes('unknown')) {
    return states.includes('failing') ? 'failing' : 'unknown';
  }
  if (states.every(state => state === 'off')) {
    return 'off';
  }
  return (
    (['failing', 'starting', 'off'] as const).find(state =>
      states.includes(state),
    ) ?? 'running'
  );
}

/** The newest lines that say something, oldest first. Plain page loads are only counted. */
function shownLines(options: {
  candidates: LogEvent[];
  everything: boolean;
  app: string;
  at: (time: number) => string;
  budget: number;
}): { lines: string[]; olderUntil?: number } {
  const { candidates, everything, app, at } = options;
  const limit = everything ? MAX_SHOWN_OF_EVERYTHING : MAX_SHOWN;
  const lines: string[] = [];
  let left = options.budget;
  for (let index = candidates.length - 1; index >= 0; index--) {
    const event = candidates[index];
    const text = everything ? event.text : shortText(event);
    const { resource, container = '?' } = event;
    const piece = resource === undefined ? '?' : pieceName(resource, app);
    const line = `${at(event.time)} ${piece}/${container} ${
      text.length > MAX_SHOWN_LENGTH
        ? `${text.slice(0, MAX_SHOWN_LENGTH)} [cut]`
        : text
    }`;
    if (lines.length >= limit || line.length > left) {
      const oldest = candidates[index + 1]?.time ?? event.time;
      const newest = candidates[candidates.length - 1].time;
      return {
        lines: lines.reverse(),
        // The next page ends before this time. When it cuts through lines of
        // one millisecond, the page brings that millisecond again.
        olderUntil:
          event.time === oldest && oldest < newest ? oldest + 1 : oldest,
      };
    }
    left -= line.length;
    lines.push(line);
  }
  return { lines: lines.reverse() };
}

function countIn(
  events: LogEvent[],
  value: (event: LogEvent) => number,
): number {
  return events.reduce((total, event) => total + value(event), 0);
}
