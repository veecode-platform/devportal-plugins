import { Cost } from '@backstage-community/plugin-cost-insights-common';
import { BillDay } from '../../api/CostPerAppClient';
import {
  averageDay,
  billDaysOf,
  billServices,
  dailyCosts,
  shortServiceName,
} from './billModel';

const DAYS: BillDay[] = [
  { date: '2026-11-01', services: { RDS: 2, Tax: 40, S3: 1 } },
  { date: '2026-11-02', services: { RDS: 3 } },
];

describe('dailyCosts', () => {
  it('leaves the taxes out of each day', () => {
    expect(dailyCosts(DAYS).map(({ date, amount }) => [date, amount])).toEqual([
      ['2026-11-01', 3],
      ['2026-11-02', 3],
    ]);
  });
});

describe('averageDay', () => {
  it('leaves out today, whose cost is still partial', () => {
    const days = dailyCosts([
      ...DAYS,
      { date: '2026-11-03', services: { RDS: 0.1 } },
    ]);

    expect(averageDay(days, new Date('2026-11-03T15:00:00Z'))).toBe(3);
  });

  it('has no average on the first day', () => {
    expect(
      averageDay(dailyCosts([DAYS[0]]), new Date('2026-11-01T15:00:00Z')),
    ).toBeNull();
  });
});

describe('billServices', () => {
  it('adds each service over the period, highest first, with the taxes', () => {
    expect(billServices(DAYS)).toEqual([
      { name: 'Tax', amount: 40 },
      { name: 'RDS', amount: 5 },
      { name: 'S3', amount: 1 },
    ]);
  });
});

describe('billDaysOf', () => {
  const aggregation = [
    { date: '2026-11-02', amount: 3 },
    { date: '2026-11-01', amount: 5 },
  ];

  it('turns the series of each service into days, in order', () => {
    const cost = {
      id: 'x',
      aggregation,
      groupedCosts: {
        service: [
          { id: 'RDS', aggregation },
          { id: 'S3', aggregation: [{ date: '2026-11-01', amount: 1 }] },
        ],
      },
    } as unknown as Cost;

    expect(billDaysOf(cost, 'Total')).toEqual([
      { date: '2026-11-01', services: { RDS: 5, S3: 1 } },
      { date: '2026-11-02', services: { RDS: 3 } },
    ]);
  });

  it('keeps the day totals under one name when there is no split by service', () => {
    expect(billDaysOf({ id: 'x', aggregation } as Cost, 'Total')).toEqual([
      { date: '2026-11-01', services: { Total: 5 } },
      { date: '2026-11-02', services: { Total: 3 } },
    ]);
  });
});

describe('shortServiceName', () => {
  it.each([
    ['Amazon Elastic Compute Cloud - Compute', 'EC2'],
    ['AWS Secrets Manager', 'Secrets Manager'],
    ['AmazonCloudWatch', 'CloudWatch'],
    ['Tax', 'Tax'],
  ])('writes %s as %s', (name, short) => {
    expect(shortServiceName(name)).toBe(short);
  });
});
