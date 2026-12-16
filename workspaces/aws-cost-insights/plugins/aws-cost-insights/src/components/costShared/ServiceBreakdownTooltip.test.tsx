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
  it('lists the largest eight services, then one row for the rest with their sum', () => {
    renderTooltip(payload);

    const rows = screen.getAllByRole('listitem').map(item => item.textContent);
    expect(rows).toEqual([
      'service-01$15.00',
      'service-02$14.00',
      'service-03$13.00',
      'service-04$12.00',
      'service-05$11.00',
      'service-06$10.00',
      'service-07$9.00',
      'service-08$8.00',
      '+7 other services$28.00',
    ]);
  });

  it('shows the date and the day total in the header', () => {
    renderTooltip(payload);

    expect(screen.getByText('Sep 1, 2026')).toBeInTheDocument();
    expect(screen.getByText('Day total')).toBeInTheDocument();
    expect(screen.getByText('$120.00')).toBeInTheDocument();
  });

  it('leaves out a service that costs nothing', () => {
    renderTooltip(payload);

    expect(screen.queryByText('service-zero')).toBeNull();
    expect(screen.queryByText('$0.00')).toBeNull();
  });

  it('gives each service name as its full title, for when the name is cut short', () => {
    renderTooltip(payload);

    expect(screen.getByTitle('service-01')).toBeInTheDocument();
  });

  it('draws nothing when no point is active', () => {
    const { container } = render(
      <TestApiProvider
        apis={[
          [translationApiRef, mockApis.translation()],
          [errorApiRef, mockErrorApi],
        ]}
      >
        <ServiceBreakdownTooltip
          active={false}
          label="2026-09-01"
          payload={payload}
          colorOf={() => 'currentColor'}
        />
      </TestApiProvider>,
    );

    expect(container).toBeEmptyDOMElement();
  });
});
