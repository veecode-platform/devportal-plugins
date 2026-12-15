import { act, fireEvent, screen } from '@testing-library/react';
import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import { platformValueApiRef, type PlatformValueApi } from '../../api';
import { CollectionStatus } from './CollectionStatus';
import { valueSummary } from './fixtures';
import { mockPlatformValueApi } from './testHelpers';

const RETRY_AFTER_COLLECT_MS = 3000;

async function renderStatus({
  api = mockPlatformValueApi(),
  onCollected = jest.fn(),
}: {
  api?: PlatformValueApi;
  onCollected?: () => void;
} = {}) {
  const rendered = await renderInTestApp(
    <TestApiProvider apis={[[platformValueApiRef, api]]}>
      <CollectionStatus
        sources={valueSummary().sources}
        onCollected={onCollected}
      />
    </TestApiProvider>,
  );
  return { ...rendered, onCollected };
}

async function drainMicrotasks() {
  for (let tick = 0; tick < 10; tick += 1) {
    await Promise.resolve();
  }
}

async function collectNow() {
  fireEvent.click(screen.getByRole('button', { name: 'Collect now' }));
  await act(drainMicrotasks);
}

async function passRetryWait() {
  await act(async () => {
    jest.advanceTimersByTime(RETRY_AFTER_COLLECT_MS);
    await drainMicrotasks();
  });
}

describe('CollectionStatus', () => {
  it('shows the first day a source covers next to its last collection', async () => {
    await renderStatus();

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

  it('asks the summary to reload once the retry wait after Collect now ends', async () => {
    jest.useFakeTimers();
    try {
      const { onCollected } = await renderStatus();

      await collectNow();
      expect(onCollected).not.toHaveBeenCalled();

      await passRetryWait();
      expect(onCollected).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('cancels the pending reload when the page unmounts before the wait ends', async () => {
    jest.useFakeTimers();
    try {
      const { onCollected, unmount } = await renderStatus();

      await collectNow();
      unmount();

      await passRetryWait();
      expect(onCollected).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });
});
