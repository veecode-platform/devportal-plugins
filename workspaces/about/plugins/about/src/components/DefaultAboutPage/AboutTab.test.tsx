import { configApiRef, fetchApiRef } from '@backstage/core-plugin-api';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/test-utils';
import { screen } from '@testing-library/react';
import { aboutApiRef } from '../../api';
import { AboutTab } from './AboutTab';

const info = {
  operatingSystem: 'host-1: Linux 6.1.0 - linux/x64',
  resourceUtilization: 'Memory: 4096/16384MB - Load: 0.50/0.30/0.20',
  nodeJsVersion: 'v22.0.0',
  backstageVersion: 'N/A',
  devportalVersion: '4.0.0',
};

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

  it.each([
    ['without settings', undefined],
    [
      'with about.latestVersionUrl of the 3.x line',
      { latestVersionUrl: 'https://versions.example.com/portal.json' },
    ],
  ])(
    'shows the installed version and asks no other site %s',
    async (_, about) => {
      await renderTab(about);

      expect(screen.getByText('4.0.0')).toBeInTheDocument();
      expect(screen.queryByText('New')).not.toBeInTheDocument();
      expect(screen.queryByText(/version check/)).not.toBeInTheDocument();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('says that a version is not reported when the backend does not know it', async () => {
    await renderTab();

    expect(
      screen.getByText('Not reported by this installation'),
    ).toBeInTheDocument();
  });
});
