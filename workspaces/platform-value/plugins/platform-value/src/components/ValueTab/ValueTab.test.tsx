import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translationApiRef } from '@backstage/core-plugin-api/alpha';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/test-utils';
import {
  permissionApiRef,
  type PermissionApi,
} from '@backstage/plugin-permission-react';
import type {
  PillarView,
  ValueOverview,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { platformValueApiRef, type PlatformValueApi } from '../../api';
import { lossAvoidedPillar, valueOverview } from './fixtures';
import { mockPlatformValueApi } from './testHelpers';
import { ValueTab } from './ValueTab';

jest.setTimeout(15_000);

async function renderValueTab({
  api = mockPlatformValueApi(),
  permission = mockApis.permission(),
}: {
  api?: PlatformValueApi;
  permission?: PermissionApi;
} = {}) {
  await renderInTestApp(
    <TestApiProvider
      apis={[
        [translationApiRef, mockApis.translation()],
        [platformValueApiRef, api],
        [permissionApiRef, permission],
      ]}
    >
      <ValueTab />
    </TestApiProvider>,
  );
  return api;
}

async function pickPeriod(name: string) {
  await userEvent.click(screen.getByRole('button', { name: 'Period' }));
  await userEvent.click(await screen.findByRole('option', { name }));
}

describe('ValueTab', () => {
  it('reads one overview for the default period and shows its sections', async () => {
    const api = await renderValueTab();

    expect(
      await screen.findByText('Last 28 days: 18 Nov to 15 Dec'),
    ).toBeInTheDocument();
    expect(screen.getByText('Detail by pillar')).toBeInTheDocument();
    expect(screen.getByText('How it is calculated')).toBeInTheDocument();
    expect(screen.getByText('Sources')).toBeInTheDocument();

    const adoption = screen.getByRole('button', { name: /^Adoption/ });
    expect(
      within(adoption).getByText('Source not connected'),
    ).toBeInTheDocument();

    expect(api.getOverview).toHaveBeenCalledTimes(1);
    expect(api.getOverview).toHaveBeenCalledWith(28);
  });

  it('reads the overview again for the period the user picks', async () => {
    const api = await renderValueTab();
    await screen.findByText('How it is calculated');

    await pickPeriod('Last 7 days');

    await waitFor(() => expect(api.getOverview).toHaveBeenLastCalledWith(7));
  });

  it('selects a pillar from its card and from the trend tabs, both ways', async () => {
    await renderValueTab();
    const queueCard = await screen.findByRole('button', {
      name: /^Queue avoided/,
    });
    expect(queueCard).toHaveAttribute('aria-pressed', 'false');

    await userEvent.click(queueCard);

    expect(queueCard).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('tab', { name: 'Queue avoided' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    await userEvent.click(screen.getByRole('tab', { name: 'Loss avoided' }));

    expect(
      screen.getByRole('button', { name: /^Loss avoided/ }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(queueCard).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows a measure in its configured currency on the card, the chart and the tables', async () => {
    const loss = lossAvoidedPillar();
    if (loss.state !== 'connected') {
      throw new Error('the loss avoided fixture is not connected');
    }
    const { headline } = loss;
    const pillar: PillarView = {
      ...loss,
      headline: {
        ...headline,
        measure: { ...headline.measure, unit: { currency: 'EUR' } },
        period: { ...headline.period, reading: { status: 'ok', value: 2500 } },
      },
    };
    await renderValueTab({
      api: mockPlatformValueApi({
        getOverview: jest.fn().mockResolvedValue(
          valueOverview({
            pillars: valueOverview().pillars.map(item =>
              item.pillar === 'loss-avoided' ? pillar : item,
            ),
          }),
        ),
      }),
    });

    const card = await screen.findByRole('button', { name: /^Loss avoided/ });
    expect(within(card).getByText('\u20ac2,500.00')).toBeInTheDocument();

    await userEvent.click(card);
    expect(screen.getByText('\u20ac0.00')).toBeInTheDocument();

    const table = screen.getByRole('table', { name: 'Loss avoided' });
    expect(within(table).getByText('\u20ac2,500.00')).toBeInTheDocument();
  });

  it('shows the error panel when the overview cannot be read', async () => {
    await renderValueTab({
      api: mockPlatformValueApi({
        getOverview: jest
          .fn()
          .mockRejectedValue(new Error('the platform value store is down')),
      }),
    });

    expect(
      await screen.findByText('the platform value store is down'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Detail by pillar')).not.toBeInTheDocument();
  });

  it('keeps the last overview under a progress bar while a new period loads', async () => {
    const getOverview = jest
      .fn<Promise<ValueOverview>, [number]>()
      .mockResolvedValueOnce(valueOverview())
      .mockReturnValueOnce(new Promise<ValueOverview>(() => {}));
    await renderValueTab({
      api: mockPlatformValueApi({ getOverview }),
    });
    await screen.findByText('How it is calculated');

    await pickPeriod('Last 90 days');

    expect(getOverview).toHaveBeenLastCalledWith(90);
    expect(await screen.findByRole('progressbar')).toBeInTheDocument();
    expect(screen.getByText('How it is calculated')).toBeInTheDocument();
    expect(screen.getByText('Detail by pillar')).toBeInTheDocument();
    expect(
      screen.getByText('Last 28 days: 18 Nov to 15 Dec'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Last 90 days:/)).not.toBeInTheDocument();
  });

  it('keeps the overview when a refresh fails, and reads again on Try again', async () => {
    const getOverview = jest
      .fn<Promise<ValueOverview>, [number]>()
      .mockResolvedValueOnce(valueOverview())
      .mockRejectedValueOnce(new Error('the platform value store is down'))
      .mockResolvedValueOnce(valueOverview());
    await renderValueTab({ api: mockPlatformValueApi({ getOverview }) });
    await screen.findByText('How it is calculated');

    await pickPeriod('Last 7 days');

    expect(
      await screen.findByText(
        'The values could not be refreshed: the platform value store is down',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /^Adoption/ }),
    ).toBeInTheDocument();
    expect(screen.getByText('How it is calculated')).toBeInTheDocument();
    expect(screen.getByText('Detail by pillar')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() =>
      expect(
        screen.queryByText(/could not be refreshed/),
      ).not.toBeInTheDocument(),
    );
    expect(getOverview).toHaveBeenCalledTimes(3);
    expect(getOverview).toHaveBeenLastCalledWith(7);
  });
});
