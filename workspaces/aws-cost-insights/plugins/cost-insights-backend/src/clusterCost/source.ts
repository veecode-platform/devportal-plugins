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

import { createHash } from 'crypto';
import { CacheService } from '@backstage/backend-plugin-api';
import { CostSourceError } from '../costPerApp/router';
import { utcDay } from '../costPerApp/usageDays';
import { ClusterAllocation, reduceAllocations } from './allocations';

/** A cluster card waits this long for OpenCost before it shows an error. */
export const OPENCOST_TIMEOUT_MS = 45_000;

/** The only two windows the cluster cards read. Each has fixed OpenCost options. */
export type ClusterWindow = 'yesterday' | '7d';

// The 7-day window is summed over its days; yesterday is one complete day.
const ACCUMULATE: Record<ClusterWindow, boolean> = {
  yesterday: false,
  '7d': true,
};

// The 7-day window includes the day in progress, so its read is kept for an
// hour. Yesterday is complete and keeps the cache's own TTL.
const SEVEN_DAY_TTL_MS = 60 * 60 * 1000;

export type ClusterCostSourceOptions = {
  /** Base URL of the OpenCost API, from aws.costInsights.opencost.baseUrl. */
  baseUrl: string | undefined;
  /** Undefined when the response cache is off, so every read asks OpenCost. */
  cache?: Pick<CacheService, 'get' | 'set'>;
  cacheTtlMs: number;
  cacheReadTimeoutMs: number;
  timeoutMs?: number;
  /** Epoch milliseconds for "now"; a read is keyed by the UTC day it was made on. */
  now?: () => number;
  fetcher?: (url: string, init: { signal: AbortSignal }) => Promise<Response>;
};

/**
 * Reads cluster allocations from OpenCost for the cluster cards. The caller
 * never supplies the window, the aggregate or any other OpenCost option: the
 * route chooses them, and this source only reduces the answer.
 */
export class ClusterCostSource {
  readonly configured: boolean;
  private readonly baseUrl: string | undefined;
  /** Names the OpenCost address in the cache key, so a new address never reads the figures of the old one. */
  private readonly sourceId: string;
  private readonly cache: Pick<CacheService, 'get' | 'set'> | undefined;
  private readonly cacheTtlMs: number;
  private readonly cacheReadTimeoutMs: number;
  private readonly timeoutMs: number;
  private readonly now: () => number;
  private readonly fetcher: NonNullable<ClusterCostSourceOptions['fetcher']>;
  private readonly inFlight = new Map<
    string,
    Promise<Record<string, ClusterAllocation>>
  >();

  constructor(options: ClusterCostSourceOptions) {
    this.baseUrl = options.baseUrl?.replace(/\/$/, '') || undefined;
    this.configured = this.baseUrl !== undefined;
    this.sourceId = createHash('sha256')
      .update(this.baseUrl ?? '')
      .digest('hex')
      .slice(0, 12);
    this.cache = options.cache;
    this.cacheTtlMs = options.cacheTtlMs;
    this.cacheReadTimeoutMs = options.cacheReadTimeoutMs;
    this.timeoutMs = options.timeoutMs ?? OPENCOST_TIMEOUT_MS;
    this.now = options.now ?? Date.now;
    this.fetcher =
      options.fetcher ?? ((url, init) => fetch(url, { signal: init.signal }));
  }

  /**
   * The reduced rows of one window, by the aggregate OpenCost groups them with.
   * Reads of one key that overlap share one call, and a failed read is not
   * kept. An empty answer is not cached, so the next read asks again.
   */
  allocations(
    window: ClusterWindow,
    aggregate: string,
  ): Promise<Record<string, ClusterAllocation>> {
    const key = `cluster-cost:${this.sourceId}:${window}:${encodeURIComponent(
      aggregate,
    )}:${utcDay(this.now())}`;
    let read = this.inFlight.get(key);
    if (!read) {
      read = this.readOrCached(key, window, aggregate).finally(() => {
        this.inFlight.delete(key);
      });
      this.inFlight.set(key, read);
    }
    return read;
  }

  private async readOrCached(
    key: string,
    window: ClusterWindow,
    aggregate: string,
  ): Promise<Record<string, ClusterAllocation>> {
    const cached = await this.readCache(key);
    if (isRecord(cached)) {
      return cached as Record<string, ClusterAllocation>;
    }

    const allocations = await this.read(window, aggregate);
    if (Object.keys(allocations).length > 0) {
      // Not awaited: a cache that stops answering must not hold the shared read.
      void this.writeCache(
        key,
        allocations,
        window === '7d' ? SEVEN_DAY_TTL_MS : this.cacheTtlMs,
      );
    }
    return allocations;
  }

  private async read(
    window: ClusterWindow,
    aggregate: string,
  ): Promise<Record<string, ClusterAllocation>> {
    if (!this.baseUrl) {
      throw new CostSourceError(
        'opencost',
        'OpenCost has no address configured',
      );
    }
    const query = new URLSearchParams({ window, aggregate });
    if (ACCUMULATE[window]) {
      query.set('accumulate', 'true');
    }

    let response: Response;
    try {
      response = await this.fetcher(
        `${this.baseUrl}/allocation/compute?${query.toString()}`,
        { signal: AbortSignal.timeout(this.timeoutMs) },
      );
    } catch {
      throw new CostSourceError(
        'opencost',
        'OpenCost is unreachable or did not answer in time',
      );
    }
    if (!response.ok) {
      throw new CostSourceError(
        'opencost',
        `OpenCost answered ${response.status}`,
      );
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new CostSourceError(
        'opencost',
        'OpenCost returned an invalid body',
      );
    }
    const allocations = reduceAllocations(body);
    if (!allocations) {
      throw new CostSourceError(
        'opencost',
        'OpenCost returned an invalid body',
      );
    }
    return allocations;
  }

  // A cache read that fails or is slower than the read timeout counts as a miss.
  private async readCache(key: string): Promise<unknown> {
    const cache = this.cache;
    if (!cache) {
      return undefined;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<undefined>(resolve => {
      timer = setTimeout(() => resolve(undefined), this.cacheReadTimeoutMs);
    });
    const read = Promise.resolve()
      .then(() => cache.get(key))
      .catch(() => undefined);
    try {
      return await Promise.race([read, late]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async writeCache(
    key: string,
    allocations: Record<string, ClusterAllocation>,
    ttlMs: number,
  ): Promise<void> {
    if (!this.cache) {
      return;
    }
    try {
      await this.cache.set(key, allocations, { ttl: ttlMs });
    } catch {
      // The next read asks OpenCost again; a cache write must not fail the card.
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
