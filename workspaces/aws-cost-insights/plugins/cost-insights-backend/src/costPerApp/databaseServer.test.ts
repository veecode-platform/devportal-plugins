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

import { Micros } from './allocate';
import {
  DatabaseServerSplit,
  HourlySessions,
  splitDatabaseServer,
} from './databaseServer';
import { usd } from './fixtures';

const appOf = (datname: string) =>
  datname.endsWith('_dev') ? datname.slice(0, -'_dev'.length) : undefined;

function hourly(
  hours: number,
  sessionsAt: (hour: number) => Array<[string, number]>,
): HourlySessions[] {
  return Array.from({ length: hours }, (_, hour) =>
    sessionsAt(hour).map(([datname, sessions]) => ({
      datname,
      hour,
      sessions,
    })),
  ).flat();
}

function measure(
  hours: number,
  samples: HourlySessions[],
  overrides: { vcpus?: number; instanceCost?: Micros } = {},
): DatabaseServerSplit {
  const split = splitDatabaseServer({
    hours,
    vcpus: overrides.vcpus ?? 2,
    instanceCost: overrides.instanceCost ?? usd(24),
    samples,
    appOf,
  });
  if (split === null) {
    throw new Error('the server should have been measured');
  }
  return split;
}

describe('splitDatabaseServer', () => {
  it('divides a saturated server by the share of the load each database carries', () => {
    const split = measure(
      24,
      hourly(24, () => [
        ['app-a_dev', 3],
        ['app-b_dev', 1],
      ]),
    );

    expect(split.usedByApp).toEqual({ 'app-a': usd(18), 'app-b': usd(6) });
    expect(split.unused).toBe(usd(0));
  });

  it('puts other databases in their own share and the capacity nothing used in unused', () => {
    const split = measure(
      24,
      hourly(24, () => [
        ['postgres', 0.5],
        ['app-a_dev', 0.5],
      ]),
    );

    expect(split.usedByApp).toEqual({ 'app-a': usd(6) });
    expect(split.usedByOther).toBe(usd(6));
    expect(split.unused).toBe(usd(12));
  });

  it.each([
    [8, false],
    [9, true],
  ])(
    'with a load sample in %s of 10 hours, measures the month: %s',
    (sampled, measured) => {
      const split = splitDatabaseServer({
        hours: 10,
        vcpus: 2,
        instanceCost: usd(10),
        samples: hourly(sampled, () => [['app-a_dev', 0.5]]),
        appOf,
      });

      expect(split !== null).toBe(measured);
    },
  );

  it('fills an hour without a sample with the measured average, so an app keeps its measured share', () => {
    const split = measure(
      10,
      hourly(9, () => [['app-a_dev', 0.5]]),
      {
        instanceCost: usd(40),
      },
    );

    expect(split.usedByApp['app-a']).toBe(usd(10));
    expect(split.avgActiveSessions['app-a']).toBe(0.5);
  });

  it('drops a sample that is not a number instead of spreading it into the split', () => {
    const split = measure(
      10,
      [
        ...hourly(9, () => [['app-a_dev', 0.5]]),
        { datname: 'app-a_dev', hour: 9, sessions: Number.NaN },
      ],
      { instanceCost: usd(40) },
    );

    expect(split.usedByApp['app-a']).toBe(usd(10));
  });
});
