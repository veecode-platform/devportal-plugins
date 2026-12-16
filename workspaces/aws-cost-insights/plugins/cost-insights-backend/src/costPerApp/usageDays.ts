/**
 * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License").
 * You may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/** Bumped when DayUsage changes shape or meaning; older rows are computed again. */
export const DAY_USAGE_VERSION = 1;

export const HOURS_PER_DAY = 24;

/**
 * The cluster side of one closed UTC day, as stored. A month is the sum of
 * its days, so nothing has to be read from Thanos when a report is asked for,
 * and a day keeps its numbers after Thanos drops the raw data.
 */
export type DayUsage = {
  /** YYYY-MM-DD, UTC. */
  day: string;
  /** OpenCost cost in dollars per namespace/app key, without shared idle. */
  openCostDirect: Record<string, number>;
  /** The same keys with idle shared among them. */
  openCostWithIdle: Record<string, number>;
  /** Byte-hours per database name, over the day. */
  databaseByteHours: Record<string, number>;
  /** Active sessions per database name, averaged over each hour of the day (0..23). */
  databaseLoad: Array<{ datname: string; hour: number; sessions: number }>;
  /** Byte-hours per namespace on the apps' volumes, over the day. */
  volumeByteHours: Record<string, number>;
  /** Whether Thanos had a database size that day. */
  databaseMeasured: boolean;
  /** Whether Thanos had a volume size that day. */
  volumesMeasured: boolean;
};

/**
 * The cluster side of a period, from the days stored for it. Each source
 * counts only the days it measured; the others do not count as zero.
 */
export type PeriodUsage = {
  /** Days with OpenCost data. */
  clusterDays: number;
  /** Days, among those, with a database size. */
  databaseDays: number;
  /** Days, among those, with a volume size. */
  filesDays: number;
  openCostDirect: Record<string, number>;
  openCostWithIdle: Record<string, number>;
  databaseByteHours: Record<string, number>;
  /** Hours count over the database days only, so a day without database data leaves no gap. */
  databaseLoad: Array<{ datname: string; hour: number; sessions: number }>;
  volumeByteHours: Record<string, number>;
};

function addInto(
  target: Record<string, number>,
  source: Readonly<Record<string, number>>,
) {
  for (const [key, value] of Object.entries(source)) {
    target[key] = (target[key] ?? 0) + value;
  }
}

/** A day counts when OpenCost had allocations for it, with and without shared idle. */
export function isMeasured(day: DayUsage): boolean {
  return (
    Object.keys(day.openCostDirect).length > 0 &&
    Object.keys(day.openCostWithIdle).length > 0
  );
}

/** Adds up the measured days, in day order. */
export function combineDays(days: readonly DayUsage[]): PeriodUsage {
  const measured = days
    .filter(isMeasured)
    .sort((a, b) => a.day.localeCompare(b.day));
  const period: PeriodUsage = {
    clusterDays: measured.length,
    databaseDays: 0,
    filesDays: 0,
    openCostDirect: Object.create(null),
    openCostWithIdle: Object.create(null),
    databaseByteHours: Object.create(null),
    databaseLoad: [],
    volumeByteHours: Object.create(null),
  };
  for (const day of measured) {
    addInto(period.openCostDirect, day.openCostDirect);
    // A key the shared-idle answer left out keeps its direct cost that day,
    // so idle is never the difference of two different sets of days.
    addInto(period.openCostWithIdle, {
      ...day.openCostDirect,
      ...day.openCostWithIdle,
    });
    if (day.databaseMeasured) {
      addInto(period.databaseByteHours, day.databaseByteHours);
      for (const sample of day.databaseLoad) {
        period.databaseLoad.push({
          ...sample,
          hour: period.databaseDays * HOURS_PER_DAY + sample.hour,
        });
      }
      period.databaseDays += 1;
    }
    if (day.volumesMeasured) {
      addInto(period.volumeByteHours, day.volumeByteHours);
      period.filesDays += 1;
    }
  }
  return period;
}

/** Cost per namespace, from the namespace/app keys; OpenCost's own top-level buckets have no namespace. */
export function namespaceTotals(
  openCostDirect: Readonly<Record<string, number>>,
): Record<string, number> {
  const totals: Record<string, number> = Object.create(null);
  for (const [key, cost] of Object.entries(openCostDirect)) {
    const [namespace] = key.split('/');
    if (!namespace.startsWith('__')) {
      totals[namespace] = (totals[namespace] ?? 0) + cost;
    }
  }
  return totals;
}

function isNumberRecord(value: unknown): value is Record<string, number> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every(
      entry => typeof entry === 'number' && Number.isFinite(entry),
    )
  );
}

function isLoadSample(
  value: unknown,
): value is DayUsage['databaseLoad'][number] {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const sample = value as Record<string, unknown>;
  return (
    typeof sample.datname === 'string' &&
    Number.isInteger(sample.hour) &&
    (sample.hour as number) >= 0 &&
    (sample.hour as number) < HOURS_PER_DAY &&
    typeof sample.sessions === 'number' &&
    Number.isFinite(sample.sessions)
  );
}

/** Reads a stored day back; anything that does not have the stored shape is undefined. */
export function parseDayUsage(day: string, json: string): DayUsage | undefined {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return undefined;
  }
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const usage = value as Record<string, unknown>;
  if (
    usage.day !== day ||
    !isNumberRecord(usage.openCostDirect) ||
    !isNumberRecord(usage.openCostWithIdle) ||
    !isNumberRecord(usage.databaseByteHours) ||
    !isNumberRecord(usage.volumeByteHours) ||
    !Array.isArray(usage.databaseLoad) ||
    !usage.databaseLoad.every(isLoadSample) ||
    typeof usage.databaseMeasured !== 'boolean' ||
    typeof usage.volumesMeasured !== 'boolean'
  ) {
    return undefined;
  }
  return usage as DayUsage;
}

/** YYYY-MM-DD of an instant, UTC. */
export function utcDay(epochMs: number): string {
  return new Date(epochMs).toISOString().slice(0, 10);
}

/** The day after a YYYY-MM-DD day. */
export function nextDay(day: string): string {
  return utcDay(Date.parse(`${day}T00:00:00Z`) + 86_400_000);
}

/** Every day from `from` up to, not including, `toExclusive`. */
export function daysBetween(from: string, toExclusive: string): string[] {
  const days: string[] = [];
  for (let day = from; day < toExclusive; day = nextDay(day)) {
    days.push(day);
  }
  return days;
}
