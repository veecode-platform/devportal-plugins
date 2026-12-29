import { Cost } from '@backstage-community/plugin-cost-insights-common';
import { BillDay } from '../../api/CostPerAppClient';
import { dayOf } from '../costShared/period';
import {
  ServiceAmount,
  sumAmounts,
  visibleServices,
} from '../costShared/serviceBreakdown';

// Cost Explorer's own name for the taxes. They are charged once, on one day,
// so in a daily chart they would hide every other day.
export const TAX_SERVICE = 'Tax';

export interface DailyCost {
  date: string;
  amount: number;
  services: ServiceAmount[];
}

/** The day in progress, whose cost is still partial. Days are UTC, as in the bill. */
export function isToday(date: string, today: Date): boolean {
  return date === dayOf(today);
}

/** The average of the whole days, or null when there is none yet. */
export function averageDay(
  days: ReadonlyArray<DailyCost>,
  today: Date,
): number | null {
  const whole = days.filter(({ date }) => !isToday(date, today));
  return whole.length > 0
    ? whole.reduce((sum, { amount }) => sum + amount, 0) / whole.length
    : null;
}

/** Each day without the taxes. */
export function dailyCosts(days: ReadonlyArray<BillDay>): DailyCost[] {
  return days.map(({ date, services }) => {
    const listed = Object.entries(services)
      .filter(([name]) => name !== TAX_SERVICE)
      .map(([name, amount]) => ({ name, amount }));
    return { date, amount: sumAmounts(listed), services: listed };
  });
}

/** Each service over the whole period, highest first, taxes included. */
export function billServices(days: ReadonlyArray<BillDay>): ServiceAmount[] {
  const totals = new Map<string, number>();
  for (const { services } of days) {
    for (const [name, amount] of Object.entries(services)) {
      totals.set(name, (totals.get(name) ?? 0) + amount);
    }
  }
  return visibleServices(
    [...totals].map(([name, amount]) => ({ name, amount })),
  );
}

type ServiceCost = {
  id: string | null;
  aggregation: Array<{ date: string; amount: number }>;
};

/** The upstream shape, as the entity, account and organization routes answer it. */
export function billDaysOf(cost: Cost, unnamed: string): BillDay[] {
  const services = (cost.groupedCosts?.service ?? []) as ServiceCost[];
  const series: ServiceCost[] =
    services.length > 0
      ? services
      : [{ id: null, aggregation: cost.aggregation }];
  const days = new Map<string, BillDay>(
    cost.aggregation.map(({ date }) => [date, { date, services: {} }]),
  );
  for (const { id, aggregation } of series) {
    const name = id ?? unnamed;
    for (const { date, amount } of aggregation) {
      const day = days.get(date) ?? { date, services: {} };
      day.services[name] = (day.services[name] ?? 0) + amount;
      days.set(date, day);
    }
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

// Short names for the services whose full name does not fit a list.
const SHORT_NAMES: Record<string, string> = {
  'Amazon Elastic Compute Cloud - Compute': 'EC2',
  'Amazon Relational Database Service': 'RDS',
  'Amazon Elastic Container Service for Kubernetes': 'EKS',
  'Amazon Elastic Kubernetes Service': 'EKS',
  'Amazon Elastic Container Service': 'ECS',
  'Amazon Elastic File System': 'EFS',
  'Amazon Elastic Load Balancing': 'ELB',
  'Amazon Simple Storage Service': 'S3',
  'Amazon Virtual Private Cloud': 'VPC',
  'AWS Key Management Service': 'KMS',
};

/** The full name stays in the row's title. */
export function shortServiceName(name: string): string {
  return SHORT_NAMES[name] ?? name.replace(/^(Amazon|AWS) ?(?=[A-Z])/, '');
}
