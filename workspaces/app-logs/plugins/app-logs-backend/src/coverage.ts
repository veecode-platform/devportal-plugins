import type { CountSeries } from './loki';
import type { Period } from './window';

const MINUTE = 60_000;
const MIN_GAP_MS = 20 * MINUTE;
/** A container needs this many health checks in a normal step to have a rhythm. */
const MIN_RHYTHM = 3;
/** Below this share of the normal rhythm, a step counts as silent. */
const SILENT_SHARE = 0.2;
/** More health checks than this are of a piece that runs, perhaps with fewer copies. */
const MAX_STRAY = 3;

export const SILENCE_REASONS = [
  'off_by_schedule',
  'not_published_yet',
  'collection_gap',
  'unknown',
] as const;

export interface Silence extends Period {
  reason: (typeof SILENCE_REASONS)[number];
  /** Set when it is the silence of one piece, and the others wrote or cannot be judged. */
  piece?: string;
}

export interface Coverage {
  silences: Silence[];
  /** Pieces with no steady lines to compare with, so nobody can tell whether some are missing. */
  withoutRhythm: string[];
}

/** What is known of when the pieces ran. */
export interface Runs {
  /** Since when a piece runs without a stop. */
  runningSince: Map<string, number>;
  /** When each piece was published for the first time. Empty unless it is known for all. */
  publishedAt: Map<string, number>;
}

export function stepFor(period: Period): number {
  const hours = (period.to - period.from) / 3600_000;
  if (hours <= 6) {
    return 120;
  }
  return hours <= 48 ? 600 : 1800;
}

/**
 * Finds the periods with no logs and says why when it can. The health checks
 * come at a steady rhythm, whatever people do in the app; a silence is where
 * the rhythm stops. Each piece has its own, because the logs of one can be
 * lost while the ones of another arrive.
 */
export function coverageOf(options: {
  /** Every piece of the app. */
  pieces: string[];
  /** Health checks per container and step. */
  series: { piece: string; points: CountSeries['points'] }[];
  /** Every other line that was read. Each one shows that the logs of its piece arrived. */
  seen: { piece: string; time: number }[];
  stepSeconds: number;
  off: Period[];
  runs: Runs;
}): Coverage {
  const { series, off, runs } = options;
  const step = options.stepSeconds * 1000;
  const stepOf = (time: number) => Math.ceil(time / step);
  const seen = new Set(
    options.seen.map(({ piece, time }) => `${piece} ${stepOf(time)}`),
  );
  const rhythms = new Map<string, boolean[]>();
  for (const { piece, points } of series) {
    const normal = medianOf(
      points.map(point => point.count).filter(count => count > 0),
    );
    if (normal >= MIN_RHYTHM) {
      const known = rhythms.get(piece);
      rhythms.set(
        piece,
        points.map(
          ({ count, time }, index) =>
            count < normal * SILENT_SHARE &&
            count <= MAX_STRAY &&
            !seen.has(`${piece} ${stepOf(time)}`) &&
            (known?.[index] ?? true),
        ),
      );
    }
  }
  const withoutRhythm = options.pieces.filter(piece => !rhythms.has(piece));
  if (rhythms.size === 0) {
    return { silences: [], withoutRhythm };
  }

  const times = series[0].points.map(point => point.time);
  const judged = [...rhythms.keys()];
  const everySilent = times.map((_, index) =>
    [...rhythms.values()].every(silent => silent[index]),
  );
  const silences: Silence[] = [];
  const isWholeApp = withoutRhythm.length === 0;
  if (isWholeApp) {
    const { publishedAt, runningSince } = runs;
    const allRun = judged.every(piece => runningSince.has(piece));
    for (const silence of periodsOf(everySilent, times, step)) {
      silences.push(
        ...explained(silence, {
          off,
          step,
          publishedAt:
            publishedAt.size > 0
              ? Math.min(...publishedAt.values())
              : undefined,
          runningSince: allRun
            ? Math.max(...judged.map(piece => runningSince.get(piece)!))
            : undefined,
        }),
      );
    }
  }
  if (!isWholeApp || judged.length > 1) {
    for (const [piece, silent] of rhythms) {
      const alone = silent.map(
        (value, index) => value && !(isWholeApp && everySilent[index]),
      );
      for (const silence of periodsOf(alone, times, step)) {
        const parts = explained(silence, {
          off,
          step,
          publishedAt: runs.publishedAt.get(piece),
          runningSince: runs.runningSince.get(piece),
        });
        for (const part of parts) {
          if (isWholeApp || part.reason !== 'off_by_schedule') {
            silences.push({ ...part, piece });
          } else if (piece === judged[0]) {
            // The schedule is the one of the whole app.
            silences.push(part);
          }
        }
      }
    }
  }
  return {
    silences: silences.sort((x, y) => x.from - y.from),
    withoutRhythm,
  };
}

function medianOf(counts: number[]): number {
  const sorted = [...counts].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

function periodsOf(silent: boolean[], times: number[], step: number): Period[] {
  const periods: Period[] = [];
  let open: Period | undefined;
  silent.forEach((value, index) => {
    const time = times[index];
    if (!value) {
      open = undefined;
    } else if (open) {
      open.to = time;
    } else {
      open = { from: time - step, to: time };
      periods.push(open);
    }
  });
  return periods;
}

/** Splits a silence into the parts that something explains and the rest. */
function explained(
  silence: Period,
  known: {
    off: Period[];
    step: number;
    publishedAt?: number;
    runningSince?: number;
  },
): Silence[] {
  const { off, step, publishedAt, runningSince } = known;
  const parts: Silence[] = [];
  let cursor = silence.from;
  // Turning on and off takes a while, so a short piece next to a known reason says nothing.
  const worthSaying = (from: number, to: number) =>
    to - from >= Math.max(MIN_GAP_MS, step);
  if (publishedAt !== undefined && publishedAt > cursor) {
    const to = Math.min(publishedAt, silence.to);
    if (worthSaying(cursor, to)) {
      parts.push({ from: cursor, to, reason: 'not_published_yet' });
    }
    cursor = to;
  }
  const rest = (to: number) => {
    if (worthSaying(cursor, to)) {
      parts.push({
        from: cursor,
        to,
        reason:
          runningSince !== undefined && runningSince <= cursor
            ? 'collection_gap'
            : 'unknown',
      });
    }
  };
  for (const period of off) {
    const from = Math.max(period.from, cursor);
    const to = Math.min(period.to, silence.to);
    if (to > from) {
      rest(from);
      parts.push({ from, to, reason: 'off_by_schedule' });
      cursor = to;
    }
  }
  rest(silence.to);
  return parts;
}
