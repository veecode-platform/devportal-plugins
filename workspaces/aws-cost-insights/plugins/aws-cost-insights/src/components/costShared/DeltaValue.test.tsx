import { render, screen } from '@testing-library/react';
import { TestApiProvider, mockApis } from '@backstage/test-utils';
import { translationApiRef } from '@backstage/core-plugin-api/alpha';
import { errorApiRef, ErrorApi } from '@backstage/core-plugin-api';
import { DeltaValue } from './DeltaValue';

const mockErrorApi = {
  post: jest.fn(),
  error$: jest.fn(),
} as unknown as ErrorApi;

const renderCompact = (current: number | null, previous: number | null) =>
  render(
    <TestApiProvider
      apis={[
        [translationApiRef, mockApis.translation()],
        [errorApiRef, mockErrorApi],
      ]}
    >
      <DeltaValue
        compact
        current={current}
        previous={previous}
        previousMonth="2026-10"
      />
    </TestApiProvider>,
  );

describe('DeltaValue compact', () => {
  it('states a rise in dollars on one line', () => {
    renderCompact(12.13, 10);

    expect(screen.getByText('+$2.13 vs Oct')).toBeInTheDocument();
  });

  it('states a fall in dollars on one line', () => {
    renderCompact(9, 10);

    expect(screen.getByText('−$1.00 vs Oct')).toBeInTheDocument();
  });

  it('calls a small move the same as the earlier month', () => {
    renderCompact(10.2, 10);

    expect(screen.getByText('≈ same as Oct')).toBeInTheDocument();
  });

  it('says there is no earlier month to compare, instead of showing zero', () => {
    renderCompact(10, null);

    expect(screen.getByText('no Oct data')).toBeInTheDocument();
  });
});
