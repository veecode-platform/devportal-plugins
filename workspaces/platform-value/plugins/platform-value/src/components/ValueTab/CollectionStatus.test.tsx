import { act, fireEvent, screen } from '@testing-library/react';
import type { DiscoveryApi, FetchApi } from '@backstage/core-plugin-api';
import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import type {
  CollectionReport,
  SourceStatus,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { platformValueApiRef, type PlatformValueApi } from '../../api';
import { PlatformValueClient } from '../../api/PlatformValueClient';
import { CollectionStatus } from './CollectionStatus';
import { errorResponse } from './testHelpers';

const BASE_URL = 'http://localhost:7007/api/platform-value';
const BEFORE = '2026-12-15T08:00:00Z';
const AFTER = '2026-12-15T08:05:00Z';
const POLL_STEP_MS = 3000;
const WAIT_CAP_MS = 2 * 60 * 1000;
const STILL_RUNNING =
  'The collection is still running. The page will show it on the next reload.';

interface Runs {
  scaffolder?: string;
  prometheus?: string;
  loki?: string;
}

function sourcesWithRuns(runs: Runs): SourceStatus[] {
  return [
    {
      id: 'scaffolder',
      state: 'up-to-date',
      lastRunAt: runs.scaffolder,
      measureIds: [],
    },
    {
      id: 'prometheus',
      state: 'up-to-date',
      lastRunAt: runs.prometheus,
      measureIds: [],
    },
    {
      id: 'loki',
      state: 'not-configured',
      lastRunAt: runs.loki,
      measureIds: [],
    },
  ];
}

function collection(
  overrides: Partial<CollectionReport> = {},
): CollectionReport {
  return {
    state: 'up-to-date',
    configuredSources: 2,
    totalSources: 3,
    lastSuccessAt: BEFORE,
    sources: sourcesWithRuns({ scaffolder: BEFORE, prometheus: BEFORE }),
    ...overrides,
  };
}

function reportWithRuns(runs: Runs): CollectionReport {
  return collection({ sources: sourcesWithRuns(runs) });
}

function apiWith(overrides: Partial<PlatformValueApi> = {}): PlatformValueApi {
  return {
    getOverview: jest.fn(),
    getCollection: jest.fn().mockResolvedValue(collection()),
    collectNow: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function clientAnswering(response: Response): PlatformValueClient {
  const discoveryApi: DiscoveryApi = {
    getBaseUrl: jest.fn().mockResolvedValue(BASE_URL),
  };
  const fetchApi = {
    fetch: jest.fn().mockResolvedValue(response),
  } as unknown as FetchApi;
  return new PlatformValueClient({ discoveryApi, fetchApi });
}

async function renderStatus({
  api = apiWith(),
  report = collection(),
  onCollected = jest.fn(),
}: {
  api?: PlatformValueApi;
  report?: CollectionReport;
  onCollected?: () => void;
} = {}) {
  const rendered = await renderInTestApp(
    <TestApiProvider apis={[[platformValueApiRef, api]]}>
      <CollectionStatus collection={report} onCollected={onCollected} />
    </TestApiProvider>,
  );
  return { ...rendered, api, onCollected };
}

async function drainMicrotasks() {
  for (let tick = 0; tick < 10; tick += 1) {
    await Promise.resolve();
  }
}

async function collectNow() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Collect now' }));
    await drainMicrotasks();
  });
}

async function advanceTime(ms: number) {
  for (let elapsed = 0; elapsed < ms; elapsed += POLL_STEP_MS) {
    await act(async () => {
      jest.advanceTimersByTime(POLL_STEP_MS);
      await drainMicrotasks();
    });
  }
}

describe('CollectionStatus', () => {
  it.each<[CollectionReport['state'], string]>([
    ['up-to-date', 'Collection up to date'],
    ['stale', 'Collection late'],
    ['failing', 'Collection failing'],
    ['never-collected', 'Not collected yet'],
  ])('shows a %p collection as %p', async (state, label) => {
    await renderStatus({ report: collection({ state }) });

    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it('gives the last collection time and how many sources are connected', async () => {
    await renderStatus();

    expect(
      screen.getByText(
        /^Last collection 15 Dec 2026, \d{2}:\d{2}\. 2 of 3 sources connected\.$/,
      ),
    ).toBeInTheDocument();
  });

  it('says no collection has succeeded when there is no last success', async () => {
    await renderStatus({
      report: collection({
        state: 'never-collected',
        lastSuccessAt: undefined,
      }),
    });

    expect(
      screen.getByText(
        'No collection has succeeded yet. 2 of 3 sources connected.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Last collection/)).not.toBeInTheDocument();
  });

  it('disables Collect now while the collection starts and waits', async () => {
    jest.useFakeTimers();
    try {
      const { api } = await renderStatus();

      await collectNow();

      expect(api.collectNow).toHaveBeenCalledTimes(1);
      expect(
        screen.getByRole('button', { name: 'Collecting…' }),
      ).toBeDisabled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps waiting while a configured run is unchanged, then calls onCollected once every configured run has changed', async () => {
    jest.useFakeTimers();
    try {
      const getCollection = jest
        .fn()
        .mockResolvedValueOnce(
          reportWithRuns({ scaffolder: AFTER, prometheus: BEFORE }),
        )
        .mockResolvedValueOnce(
          reportWithRuns({ scaffolder: AFTER, prometheus: AFTER }),
        );
      const { onCollected } = await renderStatus({
        api: apiWith({ getCollection }),
      });

      await collectNow();
      await advanceTime(POLL_STEP_MS);
      expect(getCollection).toHaveBeenCalledTimes(1);
      expect(onCollected).not.toHaveBeenCalled();
      expect(
        screen.getByRole('button', { name: 'Collecting…' }),
      ).toBeDisabled();

      await advanceTime(POLL_STEP_MS);
      expect(onCollected).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('button', { name: 'Collect now' })).toBeEnabled();

      await advanceTime(30000);
      expect(getCollection).toHaveBeenCalledTimes(2);
      expect(onCollected).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not wait for a source the collection does not configure, even one whose run never changes', async () => {
    jest.useFakeTimers();
    try {
      const getCollection = jest
        .fn()
        .mockResolvedValueOnce(
          reportWithRuns({
            scaffolder: AFTER,
            prometheus: BEFORE,
            loki: BEFORE,
          }),
        )
        .mockResolvedValueOnce(
          reportWithRuns({
            scaffolder: AFTER,
            prometheus: AFTER,
            loki: BEFORE,
          }),
        );
      const { onCollected } = await renderStatus({
        api: apiWith({ getCollection }),
      });

      await collectNow();
      await advanceTime(POLL_STEP_MS);
      expect(onCollected).not.toHaveBeenCalled();

      await advanceTime(POLL_STEP_MS);
      expect(onCollected).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps waiting through a failed read and calls onCollected when a later read shows the runs changed', async () => {
    jest.useFakeTimers();
    try {
      const getCollection = jest
        .fn()
        .mockRejectedValueOnce(new Error('the backend is restarting'))
        .mockResolvedValueOnce(
          reportWithRuns({ scaffolder: AFTER, prometheus: AFTER }),
        );
      const { onCollected } = await renderStatus({
        api: apiWith({ getCollection }),
      });

      await collectNow();
      await advanceTime(POLL_STEP_MS);
      expect(onCollected).not.toHaveBeenCalled();

      await advanceTime(POLL_STEP_MS);
      expect(onCollected).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('treats a 409 from the backend as a collection already running and waits for it', async () => {
    jest.useFakeTimers();
    try {
      const client = clientAnswering(
        errorResponse(
          409,
          'Conflict',
          'Task platform-value:collect is currently running',
        ),
      );
      const getCollection = jest
        .fn()
        .mockResolvedValue(
          reportWithRuns({ scaffolder: AFTER, prometheus: AFTER }),
        );
      const { onCollected } = await renderStatus({
        api: apiWith({
          getCollection,
          collectNow: () => client.collectNow(),
        }),
      });

      await collectNow();
      expect(
        screen.getByRole('button', { name: 'Collecting…' }),
      ).toBeDisabled();
      expect(
        screen.queryByText(/Collection could not start/),
      ).not.toBeInTheDocument();

      await advanceTime(POLL_STEP_MS);
      expect(onCollected).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('stops waiting after two minutes, says the collection is still running, and stops polling', async () => {
    jest.useFakeTimers();
    try {
      const getCollection = jest
        .fn()
        .mockResolvedValue(
          reportWithRuns({ scaffolder: BEFORE, prometheus: BEFORE }),
        );
      const { onCollected } = await renderStatus({
        api: apiWith({ getCollection }),
      });

      await collectNow();
      await advanceTime(WAIT_CAP_MS);

      expect(screen.getByText(STILL_RUNNING)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Collect now' })).toBeEnabled();
      expect(onCollected).not.toHaveBeenCalled();

      const readsAtCap = getCollection.mock.calls.length;
      expect(readsAtCap).toBeGreaterThan(0);
      await advanceTime(POLL_STEP_MS * 5);
      expect(getCollection).toHaveBeenCalledTimes(readsAtCap);
    } finally {
      jest.useRealTimers();
    }
  });

  it('stops polling when it unmounts during a wait', async () => {
    jest.useFakeTimers();
    try {
      const getCollection = jest
        .fn()
        .mockResolvedValue(
          reportWithRuns({ scaffolder: AFTER, prometheus: AFTER }),
        );
      const { unmount, onCollected } = await renderStatus({
        api: apiWith({ getCollection }),
      });

      await collectNow();
      unmount();
      await advanceTime(WAIT_CAP_MS);

      expect(getCollection).not.toHaveBeenCalled();
      expect(onCollected).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('shows the server message of a failed start, not the response body, and keeps Collect now enabled', async () => {
    const client = clientAnswering(
      errorResponse(500, 'Internal Server Error', 'store is unavailable'),
    );
    await renderStatus({
      api: apiWith({ collectNow: () => client.collectNow() }),
    });

    await collectNow();

    expect(
      await screen.findByText(
        'Collection could not start: store is unavailable',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Collect now' })).toBeEnabled();
  });
});
