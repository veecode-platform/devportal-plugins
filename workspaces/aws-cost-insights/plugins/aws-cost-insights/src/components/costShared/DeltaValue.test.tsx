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
  it.each([
    ['a rise in dollars', 12.13, 10, '+$2.13 vs Oct'],
    ['a fall in dollars', 9, 10, '−$1.00 vs Oct'],
    ['a small move as the same', 10.2, 10, '≈ same as Oct'],
    ['no earlier month, not zero', 10, null, 'no Oct data'],
  ])('states %s on one line', (_, current, previous, text) => {
    renderCompact(current, previous);

    expect(screen.getByText(text)).toBeInTheDocument();
  });
});
