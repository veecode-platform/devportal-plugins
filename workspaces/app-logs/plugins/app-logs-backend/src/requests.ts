import type { LogEvent } from './events';
import { isErrorLog, READS, type Sorted } from './problems';

const MAX_ROUTES = 12;

export interface RequestSummary {
  route: string;
  status: number;
  count: number;
  last: number;
  slowestSeconds?: number;
  /** The status looks like a failure, and only says that the person left the page. */
  leftBeforeAnswer?: true;
}

export interface Requests {
  total: number;
  slow: number;
  routes: RequestSummary[];
  /** Routes that did not fit in the list. */
  otherRoutes: number;
}

export function isRead(event: LogEvent): boolean {
  return (
    event.request !== undefined &&
    READS.has(event.request.method) &&
    event.request.status < 400
  );
}

/**
 * Counts what people did. A request is written once by each piece that it
 * passes, so only the lines closest to the person count: the ones of the login
 * proxy, or else of a web server, or else of the app.
 */
export function summarize(
  { requests, cancelled }: Pick<Sorted, 'requests' | 'cancelled'>,
  from: number,
  slowSeconds: number,
): Requests {
  const all = requests.filter(event => event.time >= from);
  const closest = [
    all.filter(event => event.request?.signedIn !== undefined),
    all.filter(event => event.server && !isErrorLog(event)),
  ];
  const counted = closest.find(some => some.length > 0) ?? all;
  const routes = new Map<string, RequestSummary>();
  let slow = 0;
  for (const event of counted) {
    const { time } = event;
    const { route, status, seconds } = event.request!;
    if (seconds !== undefined && seconds >= slowSeconds) {
      slow += 1;
    }
    const left = cancelled.has(event);
    const key = `${route} ${status} ${left}`;
    const known: RequestSummary = routes.get(key) ?? {
      route,
      status,
      count: 0,
      last: time,
      ...(left ? { leftBeforeAnswer: true } : {}),
    };
    known.count += 1;
    known.last = Math.max(known.last, time);
    if (seconds !== undefined) {
      known.slowestSeconds = Math.max(known.slowestSeconds ?? 0, seconds);
    }
    routes.set(key, known);
  }
  const isSlow = ({ slowestSeconds = 0 }: RequestSummary) =>
    slowestSeconds >= slowSeconds ? 1 : 0;
  const isWrite = (summary: RequestSummary) =>
    READS.has(summary.route.split(' ', 1)[0]) ? 0 : 1;
  const ordered = [...routes.values()].sort(
    (a, b) =>
      isSlow(b) - isSlow(a) || isWrite(b) - isWrite(a) || b.last - a.last,
  );
  return {
    total: counted.length,
    slow,
    routes: ordered.slice(0, MAX_ROUTES),
    otherRoutes: Math.max(0, ordered.length - MAX_ROUTES),
  };
}
