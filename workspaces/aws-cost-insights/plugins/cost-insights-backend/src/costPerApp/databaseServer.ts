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

import { Micros, sumMicros } from './allocate';

/** A database line is measured only when this percentage of the month's hours have a load sample. */
const COVERAGE_PERCENT = 90;

export type HourlySessions = {
  datname: string;
  /** The hour of the month, counting from 0. */
  hour: number;
  /** Average active sessions over that hour. */
  sessions: number;
};

export type DatabaseServerSplit = {
  vcpus: number;
  /** Each app's share of the instance cost, for the work its databases did. */
  usedByApp: Readonly<Record<string, Micros>>;
  /** Average active sessions over the month. */
  avgActiveSessions: Readonly<Record<string, number>>;
  /** Share of the instance cost for databases that are not an app's. */
  usedByOther: Micros;
  /** Share of the instance cost for capacity nothing used. */
  unused: Micros;
};

export type DatabaseServerInput = {
  /** Hours of the month so far: all of them for a month that has ended. */
  hours: number;
  vcpus: number;
  instanceCost: Micros;
  samples: readonly HourlySessions[];
  appOf: (datname: string) => string | undefined;
};

function sessionsByHour(
  samples: readonly HourlySessions[],
  hours: number,
): Map<number, Map<string, number>> {
  const byHour = new Map<number, Map<string, number>>();
  for (const sample of samples) {
    if (
      !Number.isInteger(sample.hour) ||
      sample.hour < 0 ||
      sample.hour >= hours ||
      !Number.isFinite(sample.sessions) ||
      sample.sessions < 0
    ) {
      continue;
    }
    const databases = byHour.get(sample.hour) ?? new Map<string, number>();
    databases.set(
      sample.datname,
      (databases.get(sample.datname) ?? 0) + sample.sessions,
    );
    byHour.set(sample.hour, databases);
  }
  return byHour;
}

/**
 * Divides the instance cost hour by hour. Each hour's capacity is the larger
 * of the vCPUs and the load the server carried, so an app's share does not
 * move with the other databases until the server is saturated. Hours without a
 * sample take the average of the measured hours, which is the same as dividing
 * the instance cost by the measured hours. Returns null when too few hours have
 * a sample, so the caller can show the line as unavailable.
 */
export function splitDatabaseServer(
  input: DatabaseServerInput,
): DatabaseServerSplit | null {
  const { hours, vcpus, instanceCost, samples, appOf } = input;
  if (!(vcpus > 0)) {
    throw new RangeError('The database server vCPU count must be above 0');
  }

  const byHour = sessionsByHour(samples, hours);
  const measured = byHour.size;
  if (measured === 0 || measured * 100 < hours * COVERAGE_PERCENT) {
    return null;
  }

  const usedFraction: Record<string, number> = {};
  const sessionTotals: Record<string, number> = {};
  let otherFraction = 0;
  for (const databases of byHour.values()) {
    let total = 0;
    for (const sessions of databases.values()) {
      total += sessions;
    }
    const capacity = Math.max(vcpus, total);
    for (const [datname, sessions] of databases) {
      const app = appOf(datname);
      if (app === undefined) {
        otherFraction += sessions / capacity;
      } else {
        usedFraction[app] = (usedFraction[app] ?? 0) + sessions / capacity;
        sessionTotals[app] = (sessionTotals[app] ?? 0) + sessions;
      }
    }
  }

  const costOf = (fraction: number): Micros =>
    Math.floor((instanceCost * fraction) / measured) as Micros;

  const usedByApp: Record<string, Micros> = {};
  for (const [app, fraction] of Object.entries(usedFraction)) {
    usedByApp[app] = costOf(fraction);
  }
  const usedByOther = costOf(otherFraction);
  const unused = (instanceCost -
    sumMicros(Object.values(usedByApp)) -
    usedByOther) as Micros;

  return {
    vcpus,
    usedByApp,
    avgActiveSessions: Object.fromEntries(
      Object.entries(sessionTotals).map(([app, total]) => [
        app,
        total / measured,
      ]),
    ),
    usedByOther,
    unused,
  };
}
