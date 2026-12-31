import { screen, waitFor } from '@testing-library/react';
import { Entity } from '@backstage/catalog-model';
import { configApiRef } from '@backstage/core-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import {
  TestApiProvider,
  mockApis,
  renderInTestApp,
} from '@backstage/test-utils';
import Summary from './Summary';

// Both draw on a canvas, which jsdom does not have.
jest.mock('./HighLightedCard', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('../../utils/generateColor', () => ({
  generateColorVariants: (color: string, count: number) =>
    Array(count).fill(color),
}));

const renderSummary = (getEntities: () => Promise<{ items: Entity[] }>) =>
  renderInTestApp(
    <TestApiProvider
      apis={[
        [configApiRef, mockApis.config()],
        [catalogApiRef, { getEntities }],
      ]}
    >
      <Summary />
    </TestApiProvider>,
  );

const entity = (kind: string, name: string) => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: { name },
});

describe('Summary', () => {
  it('shows a dash until the catalog answers, and then the totals', async () => {
    let answer: (response: { items: Entity[] }) => void = () => {};
    await renderSummary(
      () =>
        new Promise(resolve => {
          answer = resolve;
        }),
    );

    expect(screen.getAllByText('-')).toHaveLength(3);
    expect(screen.queryByText('0')).not.toBeInTheDocument();

    answer({
      items: [
        entity('Resource', 'database'),
        entity('Component', 'web'),
        entity('Component', 'worker'),
      ],
    });

    await waitFor(() => expect(screen.getByText('2')).toBeInTheDocument());
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByText('0')).toBeInTheDocument();
    expect(screen.queryByText('-')).not.toBeInTheDocument();
  });

  it('shows a dash when the catalog cannot be read', async () => {
    await renderSummary(() => Promise.reject(new Error('unavailable')));

    expect(screen.getAllByText('-')).toHaveLength(3);
  });
});
