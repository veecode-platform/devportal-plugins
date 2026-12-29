import { render, screen } from '@testing-library/react';
import { TestApiProvider, mockApis } from '@backstage/test-utils';
import { translationApiRef } from '@backstage/core-plugin-api/alpha';
import { errorApiRef, ErrorApi } from '@backstage/core-plugin-api';
import { DeltaValue } from './DeltaValue';

const mockErrorApi = {
  post: jest.fn(),
  error$: jest.fn(),
} as unknown as ErrorApi;

const renderDelta = (current: number | null, previous: number | null) =>
  render(
    <TestApiProvider
      apis={[
        [translationApiRef, mockApis.translation()],
        [errorApiRef, mockErrorApi],
      ]}
    >
      <DeltaValue
        current={current}
        previous={previous}
        previousMonth="2026-10"
      />
    </TestApiProvider>,
  );

describe('DeltaValue', () => {
  it.each([
    ['a rise in dollars', 12.13, 10, '$2.13 more than October 2026'],
    ['a fall in dollars', 9, 10, '$1.00 less than October 2026'],
    ['a small move as the same', 10.2, 10, 'About the same as October 2026'],
    [
      'no earlier month, not zero',
      10,
      null,
      'No comparable data for October 2026',
    ],
  ])('states %s', (_, current, previous, text) => {
    renderDelta(current, previous);

    expect(screen.getByText(text)).toBeInTheDocument();
  });
});
