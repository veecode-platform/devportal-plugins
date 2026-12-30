import { configApiRef, fetchApiRef } from '@backstage/core-plugin-api';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/test-utils';
import { screen } from '@testing-library/react';
import { aboutApiRef } from '../../api';
import { AboutTab } from './AboutTab';

const latestVersionUrl = 'https://versions.example.com/portal.json';

const info = {
  operatingSystem: 'host-1: Linux 6.1.0 - linux/x64',
  resourceUtilization: 'Memory: 4096/16384MB - Load: 0.50/0.30/0.20',
  nodeJsVersion: 'v22.0.0',
  backstageVersion: 'N/A',
  devportalVersion: '3.1.0',
};

const jsonResponse = (body: object, ok = true) => ({
  ok,
  status: ok ? 200 : 404,
  json: async () => body,
});

describe('AboutTab', () => {
  const fetchMock = jest.fn();
  const originalFetch = global.fetch;

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  const renderTab = async (about?: object) => {
    await renderInTestApp(
      <TestApiProvider
        apis={[
          [configApiRef, mockApis.config({ data: { about } as any })],
          [fetchApiRef, { fetch: fetchMock }],
          [aboutApiRef, { getInfo: async () => info }],
        ]}
      >
        <AboutTab />
      </TestApiProvider>,
    );
    await screen.findByText('v22.0.0');
  };

  it('makes no request and names the setting without about.latestVersionUrl', async () => {
    await renderTab();

    expect(screen.getByText('3.1.0')).toBeInTheDocument();
    expect(
      screen.getByText(
        'The version check is off: about.latestVersionUrl is not set.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('New')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('offers a newer version that about.latestVersionUrl publishes', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ version: '3.2.0' }));
    await renderTab({ latestVersionUrl });

    expect(
      await screen.findByText(
        'Its current version is 3.1.0. Update to version 3.2.0',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('New')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(latestVersionUrl);
  });

  it.each([
    ['answers with an error', () => jsonResponse({}, false)],
    ['has no version', () => jsonResponse({ name: 'portal' })],
  ])(
    'shows the current version when about.latestVersionUrl %s',
    async (_, response) => {
      fetchMock.mockImplementation(async () => response());
      await renderTab({ latestVersionUrl });

      expect(
        await screen.findByText(
          'No version was read from the address in about.latestVersionUrl.',
        ),
      ).toBeInTheDocument();
      expect(screen.getByText('3.1.0')).toBeInTheDocument();
      expect(screen.queryByText('New')).not.toBeInTheDocument();
    },
  );

  it('shows the information while about.latestVersionUrl does not answer', async () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    await renderTab({ latestVersionUrl });

    expect(screen.getByText('3.1.0')).toBeInTheDocument();
    expect(screen.queryByText('New')).not.toBeInTheDocument();
  });

  it('says that a version is not reported when the backend does not know it', async () => {
    await renderTab();

    expect(
      screen.getByText('Not reported by this installation'),
    ).toBeInTheDocument();
  });
});
