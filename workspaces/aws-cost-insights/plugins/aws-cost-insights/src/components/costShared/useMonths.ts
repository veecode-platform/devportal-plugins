import { useCallback, useEffect, useRef, useState } from 'react';
import { Load, toLoadError } from './useLoad';

export type Months<T> = {
  valueOf: (month: string) => Load<T>;
  /** Asks again for the months that failed. */
  retry: () => void;
};

const LOADING: Load<never> = { status: 'loading' };

/**
 * One answer for each of the given months. Every part of a page shares them, so
 * a month is asked for once however many cards show it, and one that fails
 * leaves the others. What was read is kept while the page is open: the caller
 * keeps `load` the same, and remounts to read something else.
 */
export function useMonths<T>(
  load: (month: string) => Promise<T>,
  months: ReadonlyArray<string>,
): Months<T> {
  const [loads, setLoads] = useState<Record<string, Load<T>>>({});
  const [attempt, setAttempt] = useState(0);
  const asked = useRef(new Set<string>());
  const failed = useRef(new Set<string>());
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const wanted = months.join(',');
  useEffect(() => {
    for (const month of wanted === '' ? [] : wanted.split(',')) {
      if (!asked.current.has(month)) {
        asked.current.add(month);
        const settle = (state: Load<T>) => {
          if (state.status === 'error') failed.current.add(month);
          if (mounted.current) {
            setLoads(previous => ({ ...previous, [month]: state }));
          }
        };
        settle(LOADING);
        load(month).then(
          value => settle({ status: 'ok', value }),
          err => settle({ status: 'error', error: toLoadError(err) }),
        );
      }
    }
  }, [load, wanted, attempt]);

  const valueOf = useCallback(
    (month: string) => loads[month] ?? LOADING,
    [loads],
  );
  const retry = useCallback(() => {
    failed.current.forEach(month => asked.current.delete(month));
    failed.current.clear();
    setAttempt(count => count + 1);
  }, []);
  return { valueOf, retry };
}
