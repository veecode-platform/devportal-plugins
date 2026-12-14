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

import { toMicros } from './allocate';
import { CostInputs } from './costPerApp';

export const usd = toMicros;

/**
 * Hand-computed month for two apps on a two-vCPU server that is saturated
 * every hour: app-a averages 0.5 active sessions and app-b 1.5, so they use a
 * quarter and three quarters of the instance cost. app-a: cluster 10, idle 4,
 * platform 2, database 7 (server 5, data 2), files 0.5, shared 1.5, total 25.
 * app-b: 30, 12, 6, 17 (server 15, data 2), 1.5, 4.5, total 71. Bill 100, so
 * not assigned is 4.
 */
export function fixtureInputs(overrides: Partial<CostInputs> = {}): CostInputs {
  return {
    billTotal: usd(100),
    clusterDirect: { 'app-a': usd(10), 'app-b': usd(30) },
    clusterWithIdle: { 'app-a': usd(14), 'app-b': usd(42) },
    platformServices: usd(8),
    database: {
      instance: usd(20),
      storage: usd(4),
      server: {
        vcpus: 2,
        usedByApp: { 'app-a': usd(5), 'app-b': usd(15) },
        avgActiveSessions: { 'app-a': 0.5, 'app-b': 1.5 },
        usedByOther: usd(0),
        unused: usd(0),
      },
      sizeBytes: { 'app-a': 1_000_000_000, 'app-b': 1_000_000_000 },
      idleRule: 'platform',
    },
    files: {
      available: true,
      total: usd(2),
      weights: { 'app-a': 1, 'app-b': 3 },
    },
    sharedAws: usd(6),
    ...overrides,
  };
}
