import { screen } from '@testing-library/react';
import { configApiRef } from '@backstage/core-plugin-api';
import {
  MockStarredEntitiesApi,
  catalogApiRef,
  entityRouteRef,
  starredEntitiesApiRef,
} from '@backstage/plugin-catalog-react';
import { VisitsStorageApi, visitsApiRef } from '@backstage/plugin-home';
import { searchApiRef } from '@backstage/plugin-search-react';
import {
  TestApiProvider,
  mockApis,
  renderInTestApp,
} from '@backstage/test-utils';
import { HomeContent } from './HomeContent';

// Both draw on a canvas, which jsdom does not have.
jest.mock('./Summary', () => ({ __esModule: true, default: () => null }));
jest.mock('./VisitedCharts', () => ({ __esModule: true, default: () => null }));

const renderHomeContent = async (veecodeHomepage?: { toolkit: object[] }) => {
  await renderInTestApp(
    <TestApiProvider
      apis={[
        [
          configApiRef,
          mockApis.config({
            data: {
              app: { support: { url: 'https://support.example.com' } },
              ...(veecodeHomepage && { veecodeHomepage }),
            } as any,
          }),
        ],
        [catalogApiRef, { getEntitiesByRefs: async () => ({ items: [] }) }],
        [starredEntitiesApiRef, new MockStarredEntitiesApi()],
        [searchApiRef, { query: jest.fn() }],
        [
          visitsApiRef,
          VisitsStorageApi.create({
            storageApi: mockApis.storage(),
            identityApi: mockApis.identity(),
          }),
        ],
      ]}
    >
      <HomeContent />
    </TestApiProvider>,
    { mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef } },
  );
};

const addressOf = (label: string) =>
  screen.getByText(label).closest('a')?.getAttribute('href');

describe('HomeContent toolkit', () => {
  it('shows the default links when veecodeHomepage.toolkit is not set', async () => {
    await renderHomeContent();

    expect(screen.getByText('Toolkit')).toBeInTheDocument();
    expect(['Docs', 'Community', 'Website', 'Support'].map(addressOf)).toEqual([
      'https://docs.platform.vee.codes/',
      'https://github.com/orgs/veecode-platform/discussions',
      'https://platform.vee.codes/',
      'https://veecode-suporte.freshdesk.com/support/login',
    ]);
  });

  it('shows only the configured links', async () => {
    await renderHomeContent({
      toolkit: [
        {
          label: 'Service desk',
          url: 'https://desk.example.com',
          icon: 'support',
        },
        { label: 'Handbook', url: '/docs/default/component/handbook' },
      ],
    });

    expect(['Service desk', 'Handbook'].map(addressOf)).toEqual([
      'https://desk.example.com',
      '/docs/default/component/handbook',
    ]);
    expect(screen.getAllByRole('link')).toHaveLength(2);
  });

  it('hides the card when the list is empty', async () => {
    await renderHomeContent({ toolkit: [] });

    expect(screen.getByText('Recently Visited')).toBeInTheDocument();
    expect(screen.queryByText('Toolkit')).not.toBeInTheDocument();
    expect(screen.queryAllByRole('link')).toEqual([]);
  });
});
