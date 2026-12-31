import { useCallback, useEffect, useState } from 'react';
import { ResponseError } from '@backstage/errors';
import { CostPerAppError } from '../../api/CostPerAppClient';

export type LoadError = {
  message: string;
  source?: string;
  /** HTTP status of the answer, when there was one. */
  status?: number;
};

export type Load<T> =
  | { status: 'loading' }
  | { status: 'ok'; value: T }
  | { status: 'error'; error: LoadError };

// The per-app routes and the Cost Explorer routes fail with different errors.
function statusOf(err: unknown): number | undefined {
  if (err instanceof CostPerAppError) return err.status;
  return err instanceof ResponseError ? err.statusCode : undefined;
}

export function toLoadError(err: unknown): LoadError {
  return {
    message: err instanceof Error ? err.message : '',
    source: err instanceof CostPerAppError ? err.source : undefined,
    status: statusOf(err),
  };
}

/**
 * Runs `load`, and runs it again when the function changes, so the caller
 * memoizes it. An answer is kept with the request that asked for it: a slow
 * one never shows under a later choice.
 */
export function useLoad<T>(load: () => Promise<T>): {
  state: Load<T>;
  retry: () => void;
} {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<{
    load: () => Promise<T>;
    attempt: number;
    state: Load<T>;
  } | null>(null);

  useEffect(() => {
    let active = true;
    const settle = (state: Load<T>) => {
      if (active) setSettled({ load, attempt, state });
    };
    load().then(
      value => settle({ status: 'ok', value }),
      err => settle({ status: 'error', error: toLoadError(err) }),
    );
    return () => {
      active = false;
    };
  }, [load, attempt]);

  const retry = useCallback(() => setAttempt(count => count + 1), []);
  const isCurrent = settled?.load === load && settled.attempt === attempt;
  return { state: isCurrent ? settled.state : { status: 'loading' }, retry };
}
