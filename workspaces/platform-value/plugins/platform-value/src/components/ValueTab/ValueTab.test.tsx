import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/test-utils';
import {
  permissionApiRef,
  type PermissionApi,
} from '@backstage/plugin-permission-react';
import type { ValueSummary } from '@veecode-platform/backstage-plugin-platform-value-common';
import { platformValueApiRef, type PlatformValueApi } from '../../api';
import { templateRunsSeries, timeSavedDetail, valueSummary } from './fixtures';
import { mockPlatformValueApi } from './testHelpers';
import { ValueTab } from './ValueTab';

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
        [platformValueApiRef, api],
        [permissionApiRef, permission],
      ]}
    >
      <ValueTab />
    </TestApiProvider>,
  );
  return api;
}

describe('ValueTab', () => {
  it('shows each headline value with its type and its days with data', async () => {
    await renderValueTab();

    const timeSaved = await screen.findByRole('button', {
      name: /time saved 270 h/i,
    });
    expect(within(timeSaved).getByText('Estimated')).toBeInTheDocument();

    const queue = screen.getByRole('button', { name: /queue avoided 19/i });
    expect(within(queue).getByText('Measured')).toBeInTheDocument();
    expect(
      within(queue).getByText('26 of 28 days with data'),
    ).toBeInTheDocument();

    const loss = screen.getByRole('button', {
      name: /loss avoided US\$ 141\.61/i,
    });
    expect(within(loss).getByText('Measured')).toBeInTheDocument();

    const adoption = screen.getByRole('button', { name: /adoption 99\.8%/i });
    expect(within(adoption).getByText('Measured')).toBeInTheDocument();
  });

  it('shows No data with its reason for a measure without data, never a zero', async () => {
    await renderValueTab({
      api: mockPlatformValueApi({
        getSummary: jest.fn().mockResolvedValue(
          valueSummary({
            status: 'no-data',
            reason: 'Prometheus returned no samples',
          }),
        ),
      }),
    });

    const loss = await screen.findByRole('button', {
      name: /loss avoided no data/i,
    });
    expect(
      within(loss).getByText('Prometheus returned no samples'),
    ).toBeInTheDocument();
    expect(within(loss).queryByText('0')).not.toBeInTheDocument();
    expect(loss).not.toHaveTextContent('US$');

    const row = screen.getByRole('row', { name: /Incident loss/ });
    expect(within(row).getByText('No data')).toBeInTheDocument();
  });

  it('opens the time saved breakdown with the templates table from its card', async () => {
    await renderValueTab();

    await userEvent.click(
      await screen.findByRole('button', { name: /time saved 270 h/i }),
    );

    const dialog = await screen.findByRole('dialog');
    const templates = await within(dialog).findByRole('table', {
      name: 'Templates',
    });
    expect(
      within(templates).getByRole('cell', { name: 'Platform team estimate' }),
    ).toBeInTheDocument();
    expect(
      within(templates).getByRole('cell', { name: '45 h' }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText('Total for the period: 270 h.'),
    ).toBeInTheDocument();
  });

  it('shows the time saved total as No data with its reason, never as 0 h', async () => {
    await renderValueTab({
      api: mockPlatformValueApi({
        getTimeSaved: jest
          .fn()
          .mockResolvedValue(
            timeSavedDetail({ status: 'no-data', reason: 'No completed runs' }),
          ),
      }),
    });

    await userEvent.click(
      await screen.findByRole('button', { name: /time saved 270 h/i }),
    );

    const dialog = await screen.findByRole('dialog');
    expect(
      await within(dialog).findByText(
        'Total for the period: No data (No completed runs).',
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByText(/Total for the period: 0 h/),
    ).not.toBeInTheDocument();
  });

  it('shows the time saved total as Could not read with its message', async () => {
    await renderValueTab({
      api: mockPlatformValueApi({
        getTimeSaved: jest
          .fn()
          .mockResolvedValue(
            timeSavedDetail({ status: 'error', message: 'query timed out' }),
          ),
      }),
    });

    await userEvent.click(
      await screen.findByRole('button', { name: /time saved 270 h/i }),
    );

    const dialog = await screen.findByRole('dialog');
    expect(
      await within(dialog).findByText(
        'Total for the period: Could not read: query timed out.',
      ),
    ).toBeInTheDocument();
  });

  it('says so instead of drawing an empty chart when no runs fall in the period', async () => {
    await renderValueTab({
      api: mockPlatformValueApi({
        getSeries: jest.fn().mockResolvedValue(templateRunsSeries([])),
      }),
    });

    expect(
      await screen.findByText('No runs in this period'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('img', { name: /Template runs per day/ }),
    ).not.toBeInTheDocument();
  });

  it('keeps the last values under a progress bar while a new period loads', async () => {
    let finishReload: (summary: ValueSummary) => void = () => undefined;
    const reload = new Promise<ValueSummary>(resolve => {
      finishReload = resolve;
    });
    const api = mockPlatformValueApi({
      getSummary: jest
        .fn()
        .mockResolvedValueOnce(valueSummary())
        .mockReturnValueOnce(reload),
    });
    await renderValueTab({ api });
    await screen.findByRole('img', { name: /Template runs per day/ });

    await userEvent.click(screen.getByRole('button', { name: 'Period' }));
    await userEvent.click(
      await screen.findByRole('option', { name: 'Last 7 days' }),
    );

    await waitFor(() => expect(api.getSummary).toHaveBeenLastCalledWith(7));
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /time saved 270 h/i }),
    ).toBeInTheDocument();

    finishReload(valueSummary());
    await waitFor(() =>
      expect(screen.queryByRole('progressbar')).not.toBeInTheDocument(),
    );
  });

  it('lists the days of another measure and reads a day without data with its reason', async () => {
    await renderValueTab({
      api: mockPlatformValueApi({
        getSeries: jest.fn().mockResolvedValue(
          templateRunsSeries([
            { day: '2026-12-14', reading: { status: 'ok', value: 4 } },
            {
              day: '2026-12-15',
              reading: { status: 'no-data', reason: 'No samples that day' },
            },
          ]),
        ),
      }),
    });

    const measures = await screen.findByRole('table', { name: 'All measures' });
    await userEvent.click(
      within(measures).getByRole('button', { name: 'Incident loss' }),
    );

    const dialog = await screen.findByRole('dialog');
    const days = await within(dialog).findByRole('table', {
      name: 'Values per day',
    });
    expect(
      within(days).getByRole('cell', {
        name: 'No data (No samples that day)',
      }),
    ).toBeInTheDocument();
  });

  it('draws no bar for a day without data and names the days with data in the chart', async () => {
    await renderValueTab({
      api: mockPlatformValueApi({
        getSeries: jest.fn().mockResolvedValue(
          templateRunsSeries([
            { day: '2026-12-13', reading: { status: 'ok', value: 4 } },
            {
              day: '2026-12-14',
              reading: { status: 'no-data', reason: 'No samples that day' },
            },
            { day: '2026-12-15', reading: { status: 'ok', value: 0 } },
          ]),
        ),
      }),
    });

    const chart = await screen.findByRole('img', {
      name: /2 of 3 days with data, 4 in total/,
    });
    expect(within(chart).getByText('4')).toBeInTheDocument();
    expect(within(chart).queryByText('0')).not.toBeInTheDocument();
  });

  it('shows Not configured for each category without a headline measure', async () => {
    await renderValueTab({
      api: mockPlatformValueApi({
        getSummary: jest.fn().mockResolvedValue({
          ...valueSummary(),
          headlines: { 'time-saved': 'time-saved' },
        }),
      }),
    });

    expect(await screen.findAllByText('Not configured')).toHaveLength(3);
  });

  it('asks for the values of the period the user picks', async () => {
    const api = await renderValueTab();
    await screen.findByRole('button', { name: /time saved 270 h/i });

    await userEvent.click(screen.getByRole('button', { name: 'Period' }));
    await userEvent.click(
      await screen.findByRole('option', { name: 'Last 7 days' }),
    );

    await waitFor(() => expect(api.getSummary).toHaveBeenLastCalledWith(7));
  });

  it('shows each configured source with its last collection and its last error', async () => {
    const api = await renderValueTab();

    expect(
      await screen.findByText(/^Template runs: last collected .*2026/),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Prometheus: not collected yet'),
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Prometheus: query timed out after 30 seconds',
    );
    expect(screen.queryByText(/^Loki:/)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Collect now' }));
    await waitFor(() => expect(api.collectNow).toHaveBeenCalledTimes(1));
  });
});
