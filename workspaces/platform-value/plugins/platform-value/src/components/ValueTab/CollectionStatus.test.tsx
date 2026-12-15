import { act, fireEvent, screen } from '@testing-library/react';
import type { DiscoveryApi, FetchApi } from '@backstage/core-plugin-api';
import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import type {
  SourceId,
  ValueSummary,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { platformValueApiRef, type PlatformValueApi } from '../../api';
import { PlatformValueClient } from '../../api/PlatformValueClient';
import { CollectionStatus } from './CollectionStatus';
import { valueSummary } from './fixtures';
import { errorResponse, mockPlatformValueApi } from './testHelpers';

const BASE_URL = 'http://localhost:7007/api/platform-value';
const BEFORE = '2026-12-15T08:00:00Z';
const AFTER = '2026-12-15T08:05:00Z';
const DAYS = 28;
const POLL_STEP_MS = 3000;
const WAIT_CAP_MS = 2 * 60 * 1000;
const STILL_RUNNING =
  'The collection is still running. The page will show it on the next reload.';

type RunTimes = Partial<Record<SourceId, string>>;

function sourcesWithRuns(runs: RunTimes): ValueSummary['sources'] {
  return valueSummary().sources.map(source =>
    source.id in runs ? { ...source, lastRunAt: runs[source.id] } : source,
  );
}

function summaryWithRuns(runs: RunTimes): ValueSummary {
  return { ...valueSummary(), sources: sourcesWithRuns(runs) };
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
  api = mockPlatformValueApi(),
  sources = sourcesWithRuns({ scaffolder: BEFORE, prometheus: BEFORE }),
  onCollected = jest.fn(),
}: {
  api?: PlatformValueApi;
  sources?: ValueSummary['sources'];
  onCollected?: () => void;
} = {}) {
  const rendered = await renderInTestApp(
    <TestApiProvider apis={[[platformValueApiRef, api]]}>
      <CollectionStatus
        sources={sources}
        days={DAYS}
        onCollected={onCollected}
      />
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
  it('shows the first day a source covers next to its last collection', async () => {
    await renderStatus({ sources: valueSummary().sources });

    expect(
      screen.getByText(
        new RegExp(
          `^Template runs: last collected .*, covered from ${new Date(
            2026,
            10,
            18,
          ).toLocaleDateString()}$`,
        ),
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/covered from/)).toHaveLength(1);
  });

  it('keeps collecting while only the scaffolder run changes, then reloads the page once when every configured run has changed', async () => {
    jest.useFakeTimers();
    try {
      const getSummary = jest
        .fn()
        .mockResolvedValueOnce(
          summaryWithRuns({ scaffolder: AFTER, prometheus: BEFORE }),
        )
        .mockResolvedValueOnce(
          summaryWithRuns({ scaffolder: AFTER, prometheus: AFTER }),
        );
      const { api, onCollected } = await renderStatus({
        api: mockPlatformValueApi({ getSummary }),
      });

      await collectNow();
      expect(
        screen.getByRole('button', { name: 'Collecting…' }),
      ).toBeDisabled();

      await advanceTime(POLL_STEP_MS);
      expect(api.getSummary).toHaveBeenCalledTimes(1);
      expect(api.getSummary).toHaveBeenLastCalledWith(DAYS);
      expect(onCollected).not.toHaveBeenCalled();
      expect(
        screen.getByRole('button', { name: 'Collecting…' }),
      ).toBeDisabled();

      await advanceTime(POLL_STEP_MS);
      expect(onCollected).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('button', { name: 'Collect now' })).toBeEnabled();

      await advanceTime(30000);
      expect(api.getSummary).toHaveBeenCalledTimes(2);
      expect(onCollected).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not wait for an unconfigured source, even one whose run never changes', async () => {
    jest.useFakeTimers();
    try {
      const sources = sourcesWithRuns({
        scaffolder: BEFORE,
        prometheus: BEFORE,
        loki: BEFORE,
      });
      const getSummary = jest
        .fn()
        .mockResolvedValueOnce(
          summaryWithRuns({
            scaffolder: AFTER,
            prometheus: BEFORE,
            loki: BEFORE,
          }),
        )
        .mockResolvedValueOnce(
          summaryWithRuns({
            scaffolder: AFTER,
            prometheus: AFTER,
            loki: BEFORE,
          }),
        );
      const { onCollected } = await renderStatus({
        api: mockPlatformValueApi({ getSummary }),
        sources,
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
      const api = mockPlatformValueApi({
        getSummary: jest
          .fn()
          .mockResolvedValue(
            summaryWithRuns({ scaffolder: AFTER, prometheus: AFTER }),
          ),
        collectNow: () => client.collectNow(),
      });
      const { onCollected } = await renderStatus({ api });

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

  it('stops waiting after two minutes and says the collection is still running', async () => {
    jest.useFakeTimers();
    try {
      const { api, onCollected } = await renderStatus({
        api: mockPlatformValueApi({
          getSummary: jest
            .fn()
            .mockResolvedValue(
              summaryWithRuns({ scaffolder: BEFORE, prometheus: BEFORE }),
            ),
        }),
      });

      await collectNow();
      await advanceTime(WAIT_CAP_MS);

      expect(screen.getByText(STILL_RUNNING)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Collect now' })).toBeEnabled();
      expect(onCollected).not.toHaveBeenCalled();
      expect(api.getSummary).toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('clears its polling timers when the page unmounts while a collection waits', async () => {
    jest.useFakeTimers();
    try {
      const { api, onCollected, unmount } = await renderStatus({
        api: mockPlatformValueApi({
          getSummary: jest
            .fn()
            .mockResolvedValue(
              summaryWithRuns({ scaffolder: AFTER, prometheus: AFTER }),
            ),
        }),
      });

      await collectNow();
      unmount();
      expect(jest.getTimerCount()).toBe(0);

      await advanceTime(WAIT_CAP_MS);
      expect(api.getSummary).not.toHaveBeenCalled();
      expect(onCollected).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('shows the server message of a failed start, not the response body', async () => {
    const client = clientAnswering(
      errorResponse(500, 'Internal Server Error', 'store is unavailable'),
    );
    await renderStatus({
      api: mockPlatformValueApi({ collectNow: () => client.collectNow() }),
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
