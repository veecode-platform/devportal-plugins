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

import { mockServices } from '@backstage/backend-test-utils';
import { dayUsage, memoryUsageStore } from './fixtures';
import { refreshUsageDays } from './refresh';
import { daysBetween, DayUsage } from './usageDays';

const NOON_ON_16 = Date.parse('2026-12-16T12:00:00Z');

function unmeasured(day: string): DayUsage {
  return dayUsage(day, { openCostDirect: {}, openCostWithIdle: {} });
}

describe('refreshUsageDays', () => {
  it('stores each settled day of the last 28 days, oldest first, and leaves out the day still settling', async () => {
    const store = memoryUsageStore();
    const fetchDay = jest.fn(async (day: string) => dayUsage(day));

    const result = await refreshUsageDays({
      store,
      fetchDay,
      now: NOON_ON_16,
      logger: mockServices.logger.mock(),
    });

    expect(result.stored).toHaveLength(28);
    expect(result.stored[0]).toBe('2026-11-18');
    expect(result.stored[27]).toBe('2026-12-15');
    expect(fetchDay.mock.calls.map(([day]) => day)).toEqual(result.stored);
    expect(store.saved().map(usage => usage.day)).toEqual(result.stored);
    expect(result.empty).toEqual([]);
    expect(result.failed).toBeUndefined();
  });

  it.each([
    ['2026-12-16T00:30:00Z', '2026-12-14'],
    ['2026-12-16T01:00:00Z', '2026-12-15'],
  ])(
    'reads a day one hour after it closes: at %s the last day read is %s',
    async (now, last) => {
      const store = memoryUsageStore();

      const result = await refreshUsageDays({
        store,
        fetchDay: async day => dayUsage(day),
        now: Date.parse(now),
        logger: mockServices.logger.mock(),
      });

      expect(result.stored[result.stored.length - 1]).toBe(last);
    },
  );

  it('does not read a day that is already stored', async () => {
    const stored = daysBetween('2026-11-18', '2026-12-11').map(day =>
      dayUsage(day),
    );
    const store = memoryUsageStore(stored);
    const fetchDay = jest.fn(async (day: string) => dayUsage(day));

    const result = await refreshUsageDays({
      store,
      fetchDay,
      now: NOON_ON_16,
      logger: mockServices.logger.mock(),
    });

    expect(result.stored).toEqual([
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
      '2026-12-14',
      '2026-12-15',
    ]);
    expect(fetchDay.mock.calls.map(([day]) => day)).toEqual(result.stored);
  });

  it('does not store a day OpenCost has no data for, and reports it as empty so the next run asks again', async () => {
    const store = memoryUsageStore();

    const result = await refreshUsageDays({
      store,
      fetchDay: async day =>
        day === '2026-12-10' ? unmeasured(day) : dayUsage(day),
      now: NOON_ON_16,
      logger: mockServices.logger.mock(),
    });

    expect(result.empty).toEqual(['2026-12-10']);
    expect(result.stored).toHaveLength(27);
    expect(result.stored).not.toContain('2026-12-10');
    expect(await store.getDays('2026-12-10', '2026-12-11')).toEqual([]);
  });

  it('stops at the first day that fails, keeps the days before it, and leaves the later days for the next run', async () => {
    const store = memoryUsageStore();
    const logger = mockServices.logger.mock();
    const fetchDay = jest.fn(async (day: string) => {
      if (day === '2026-12-10') {
        throw new Error('thanos did not answer');
      }
      return dayUsage(day);
    });

    const result = await refreshUsageDays({
      store,
      fetchDay,
      now: NOON_ON_16,
      logger,
    });

    expect(result.failed).toBe('2026-12-10');
    expect(result.stored).toEqual(daysBetween('2026-11-18', '2026-12-10'));
    expect(fetchDay.mock.calls.map(([day]) => day)).toEqual(
      daysBetween('2026-11-18', '2026-12-11'),
    );
    expect(store.saved().map(usage => usage.day)).toEqual(result.stored);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('2026-12-10'),
      expect.anything(),
    );
  });

  it('reads and saves nothing when the run is cancelled before its first day', async () => {
    const store = memoryUsageStore();
    const controller = new AbortController();
    controller.abort();
    const fetchDay = jest.fn(async (day: string) => dayUsage(day));

    const result = await refreshUsageDays({
      store,
      fetchDay,
      now: NOON_ON_16,
      logger: mockServices.logger.mock(),
      signal: controller.signal,
    });

    expect(result).toEqual({ stored: [], empty: [], aborted: true });
    expect(fetchDay).not.toHaveBeenCalled();
    expect(store.saved()).toEqual([]);
  });

  it('does not save the day it was reading when the run is cancelled during that read', async () => {
    const store = memoryUsageStore();
    const controller = new AbortController();
    const fetchDay = jest.fn(async (day: string) => {
      if (day === '2026-12-10') {
        controller.abort();
      }
      return dayUsage(day);
    });

    const result = await refreshUsageDays({
      store,
      fetchDay,
      now: NOON_ON_16,
      logger: mockServices.logger.mock(),
      signal: controller.signal,
    });

    expect(result.aborted).toBe(true);
    expect(result.failed).toBeUndefined();
    expect(result.stored).toEqual(daysBetween('2026-11-18', '2026-12-10'));
    expect(store.saved().map(usage => usage.day)).toEqual(result.stored);
    expect(fetchDay.mock.calls.map(([day]) => day)).toEqual(
      daysBetween('2026-11-18', '2026-12-11'),
    );
  });
});
