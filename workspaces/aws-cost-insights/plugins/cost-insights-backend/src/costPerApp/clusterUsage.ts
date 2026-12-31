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

/** Who used the cluster's capacity in the period, as parts of 1 that add up to 1. */
export type ClusterUsage = {
  apps: number;
  platform: number;
  /** Workloads that are neither a labelled app nor in a platform namespace. */
  other: number;
  idle: number;
  /** The platform's part by namespace, largest first. */
  platformNamespaces: Array<{ namespace: string; share: number }>;
};

function sumOf(values: Iterable<number>): number {
  let total = 0;
  for (const value of values) {
    total += value;
  }
  return total;
}

// OpenCost may report idle capacity as a bucket of its own beside the shared
// answer, which already has it. Counting the bucket would count it twice.
function withoutIdleBucket(costs: Readonly<Record<string, number>>): number {
  return sumOf(
    Object.entries(costs)
      .filter(([key]) => !key.startsWith('__idle__'))
      .map(([, cost]) => cost),
  );
}

type ClusterCosts = {
  /** Cost per namespace/app key, without idle. */
  direct: Readonly<Record<string, number>>;
  /** The same keys with idle capacity shared among them. */
  withIdle: Readonly<Record<string, number>>;
};

/** The cost of the whole cluster in OpenCost's dollars, idle capacity included once. */
function clusterCapacity({ direct, withIdle }: ClusterCosts): number {
  // Rounding in OpenCost can put the shared answer just under the direct one.
  return Math.max(withoutIdleBucket(direct), withoutIdleBucket(withIdle));
}

/**
 * What an OpenCost dollar is worth on the bill: the EC2 machines the bill
 * charged over the same days, for each dollar of the cluster in OpenCost. It is
 * never above 1, because the account may also run machines outside the cluster.
 * It is 1 when there is nothing to compare: no machine cost on the bill, as
 * with Fargate or machines billed in another account, or no cluster cost.
 */
export function clusterPriceFactor(
  options: ClusterCosts & { machinesUsd: number },
): number {
  const { machinesUsd } = options;
  const capacity = clusterCapacity(options);
  return machinesUsd > 0 && capacity > 0
    ? Math.min(1, machinesUsd / capacity)
    : 1;
}

/**
 * OpenCost prices the cluster at list price, so its dollars do not add up to
 * the bill. Only the proportions are used: what each group requested or used,
 * over the same cost with idle capacity shared in, which is the whole cluster.
 */
export function clusterUsage(
  options: ClusterCosts & {
    /** The part of `direct` that belongs to an app. */
    apps: number;
    /** The part of `direct` in each platform namespace. */
    platformByNamespace: Readonly<Record<string, number>>;
  },
): ClusterUsage | null {
  const { direct, apps, platformByNamespace } = options;
  const used = withoutIdleBucket(direct);
  const capacity = clusterCapacity(options);
  if (!(capacity > 0)) {
    return null;
  }
  const platform = sumOf(Object.values(platformByNamespace));
  return {
    apps: apps / capacity,
    platform: platform / capacity,
    other: Math.max(0, used - apps - platform) / capacity,
    idle: (capacity - used) / capacity,
    platformNamespaces: Object.entries(platformByNamespace)
      .filter(([, cost]) => cost > 0)
      .map(([namespace, cost]) => ({ namespace, share: cost / capacity }))
      .sort((a, b) => b.share - a.share),
  };
}
