import { render, screen } from '@testing-library/react';
import { TestApiProvider, mockApis } from '@backstage/test-utils';
import { translationApiRef } from '@backstage/core-plugin-api/alpha';
import { errorApiRef, ErrorApi } from '@backstage/core-plugin-api';
import { ServiceBreakdownTooltip } from './ServiceBreakdownTooltip';

const mockErrorApi = {
  post: jest.fn(),
  error$: jest.fn(),
} as unknown as ErrorApi;

// Fifteen services that cost something, plus one that costs nothing. service-01
// is the largest (15) and service-15 the smallest (1). The payload lists the
// smallest first, so the sorting is checked, not assumed.
const services = Array.from({ length: 15 }, (_, index) => ({
  name: `service-${String(index + 1).padStart(2, '0')}`,
  value: 15 - index,
}));
const payload = [
  { name: 'service-zero', value: 0 },
  ...services.slice().reverse(),
];

const renderTooltip = (entries: typeof payload) =>
  render(
    <TestApiProvider
      apis={[
        [translationApiRef, mockApis.translation()],
        [errorApiRef, mockErrorApi],
      ]}
    >
      <ServiceBreakdownTooltip
        active
        label="2026-09-01"
        payload={entries}
        colorOf={() => 'currentColor'}
      />
    </TestApiProvider>,
  );

describe('ServiceBreakdownTooltip', () => {
  it('shows the day total, the largest eight services and one row for the rest, without a free service', () => {
    renderTooltip(payload);

    expect(screen.getByText('Sep 1, 2026')).toBeInTheDocument();
    expect(screen.getByText('$120.00')).toBeInTheDocument();
    const rows = screen.getAllByRole('listitem').map(item => item.textContent);
    expect(rows).toHaveLength(9);
    expect(rows[0]).toBe('service-01$15.00');
    expect(rows[7]).toBe('service-08$8.00');
    expect(rows[8]).toBe('+7 other services$28.00');
    expect(screen.queryByText('service-zero')).toBeNull();
  });
});
