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

import { CostSourceError } from '../costPerApp/router';
import { ClusterCostSource } from './source';

const BASE = 'http://opencost.example/';
const DAY = Date.parse('2026-12-27T12:00:00Z');
const DAY_TTL_MS = 24 * 60 * 60 * 1000;

const BODY = {
  data: [
    {
      'shared-namespace': {
        name: 'shared-namespace',
        cpuCost: 1,
        ramCost: 1,
        totalCost: 2,
      },
    },
  ],
};

function answer(status: number, body: unknown = BODY): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function memoryCache() {
  const store = new Map<string, any>();
  return {
    store,
    get: jest.fn(async (key: string): Promise<any> => store.get(key)),
    set: jest.fn(async (key: string, value: any): Promise<void> => {
      store.set(key, value);
    }),
  };
}

// A cache that ends each entry when its ttl passes, on the clock the test moves.
function expiringCache(now: () => number) {
  const store = new Map<string, { value: any; expiresAt: number }>();
  return {
    get: jest.fn(async (key: string): Promise<any> => {
      const entry = store.get(key);
      return entry && entry.expiresAt > now() ? entry.value : undefined;
    }),
    set: jest.fn(
      async (
        key: string,
        value: any,
        options: { ttl: number },
      ): Promise<void> => {
        store.set(key, { value, expiresAt: now() + options.ttl });
      },
    ),
  };
}

function sourceWith(
  fetcher: jest.Mock,
  extra: Partial<ConstructorParameters<typeof ClusterCostSource>[0]> = {},
) {
  return new ClusterCostSource({
    baseUrl: BASE,
    cacheTtlMs: 1000,
    cacheReadTimeoutMs: 100,
    now: () => DAY,
    fetcher,
    ...extra,
  });
}

describe('ClusterCostSource', () => {
  it('is not configured without an OpenCost address', () => {
    const source = new ClusterCostSource({
      baseUrl: undefined,
      cacheTtlMs: 1000,
      cacheReadTimeoutMs: 100,
    });

    expect(source.configured).toBe(false);
  });

  it('asks OpenCost for the fixed options of the window, and nothing else', async () => {
    const fetcher = jest.fn(async () => answer(200));
    const source = sourceWith(fetcher);

    await source.allocations('7d', 'label:app.kubernetes.io/part-of');

    expect(fetcher).toHaveBeenCalledWith(
      'http://opencost.example/allocation/compute?window=7d&aggregate=label%3Aapp.kubernetes.io%2Fpart-of&accumulate=true',
      { signal: expect.any(AbortSignal) },
    );
  });

  it('asks for yesterday without accumulating it', async () => {
    const fetcher = jest.fn(
      async (_url: string, _init: { signal: AbortSignal }) => answer(200),
    );

    await sourceWith(fetcher).allocations('yesterday', 'namespace');

    expect(fetcher.mock.calls[0][0]).toBe(
      'http://opencost.example/allocation/compute?window=yesterday&aggregate=namespace',
    );
  });

  it('reduces the rows it returns', async () => {
    const source = sourceWith(jest.fn(async () => answer(200)));

    await expect(source.allocations('yesterday', 'namespace')).resolves.toEqual(
      {
        'shared-namespace': {
          name: 'shared-namespace',
          cpuCost: 1,
          ramCost: 1,
          totalCost: 2,
          efficiency: null,
        },
      },
    );
  });

  it('fails with a source error when OpenCost is unreachable', async () => {
    const source = sourceWith(
      jest.fn(async () => {
        throw new Error('connect ECONNREFUSED');
      }),
    );

    await expect(
      source.allocations('yesterday', 'namespace'),
    ).rejects.toBeInstanceOf(CostSourceError);
  });

  it('fails with a source error when OpenCost answers an error status', async () => {
    const source = sourceWith(jest.fn(async () => answer(500, {})));

    await expect(
      source.allocations('yesterday', 'namespace'),
    ).rejects.toMatchObject({ source: 'opencost' });
  });

  it('fails with a source error when OpenCost returns a body that is not JSON', async () => {
    const source = sourceWith(
      jest.fn(
        async () => new Response('<html>gateway</html>', { status: 200 }),
      ),
    );

    await expect(
      source.allocations('yesterday', 'namespace'),
    ).rejects.toMatchObject({ source: 'opencost' });
  });

  it('fails with a source error when a JSON answer is not an allocation answer, and does not keep it', async () => {
    const cache = memoryCache();
    const source = sourceWith(
      jest.fn(async () => answer(200, { code: 500, data: null })),
      { cache },
    );

    await expect(source.allocations('7d', 'namespace')).rejects.toMatchObject({
      source: 'opencost',
    });
    expect(cache.set).not.toHaveBeenCalled();
  });

  it('gives up on an OpenCost that does not answer in time', async () => {
    const fetcher = jest.fn(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal.addEventListener('abort', () =>
            reject(new Error('aborted')),
          );
        }),
    );
    const source = sourceWith(fetcher, { timeoutMs: 20 });

    await expect(
      source.allocations('yesterday', 'namespace'),
    ).rejects.toBeInstanceOf(CostSourceError);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('serves a day it has read from the cache, without asking OpenCost again', async () => {
    const cache = memoryCache();
    const fetcher = jest.fn(async () => answer(200));
    const source = sourceWith(fetcher, { cache });

    const first = await source.allocations('yesterday', 'namespace');
    const second = await source.allocations('yesterday', 'namespace');

    expect(second).toEqual(first);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(cache.set).toHaveBeenCalledWith(
      expect.stringMatching(
        /^cluster-cost:[0-9a-f]{12}:yesterday:namespace:2026-12-27$/,
      ),
      first,
      { ttl: 1000 },
    );
  });

  it('asks OpenCost again on the next UTC day', async () => {
    const cache = memoryCache();
    const fetcher = jest.fn(async () => answer(200));
    let now = DAY;
    const source = sourceWith(fetcher, { cache, now: () => now });

    await source.allocations('yesterday', 'namespace');
    now = Date.parse('2026-12-28T00:30:00Z');
    await source.allocations('yesterday', 'namespace');

    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('keeps each aggregate and window in its own cache entry', async () => {
    const cache = memoryCache();
    const fetcher = jest.fn(async () => answer(200));
    const source = sourceWith(fetcher, { cache });

    await source.allocations('7d', 'namespace');
    await source.allocations('7d', 'label:app');
    await source.allocations('yesterday', 'namespace');

    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('does not read the figures of another OpenCost address from the cache', async () => {
    const cache = memoryCache();
    const first = jest.fn(async () => answer(200));
    const second = jest.fn(async () => answer(200));

    await sourceWith(first, { cache }).allocations('7d', 'namespace');
    await sourceWith(second, {
      cache,
      baseUrl: 'http://other-opencost.example',
    }).allocations('7d', 'namespace');

    expect(second).toHaveBeenCalledTimes(1);
  });

  it('answers while a cache write never ends, and lets later reads through', async () => {
    const cache = {
      get: jest.fn(async () => undefined),
      set: jest.fn(() => new Promise<void>(() => undefined)),
    };
    const fetcher = jest.fn(async () => answer(200));
    const source = sourceWith(fetcher, { cache });

    await expect(source.allocations('7d', 'namespace')).resolves.toBeDefined();
    await expect(source.allocations('7d', 'namespace')).resolves.toBeDefined();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('does not keep an empty answer, so the next read asks again', async () => {
    const cache = memoryCache();
    const fetcher = jest.fn(async () => answer(200, { data: [] }));
    const source = sourceWith(fetcher, { cache });

    await source.allocations('yesterday', 'namespace');
    await source.allocations('yesterday', 'namespace');

    expect(cache.set).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('reads OpenCost when the cache fails or answers too slowly', async () => {
    const failing = {
      get: jest.fn(async () => {
        throw new Error('cache down');
      }),
      set: jest.fn(async () => {
        throw new Error('cache down');
      }),
    };
    const slow = {
      get: jest.fn(() => new Promise<undefined>(() => undefined)),
      set: jest.fn(async () => undefined),
    };
    const fetcher = jest.fn(async () => answer(200));

    await expect(
      sourceWith(fetcher, { cache: failing }).allocations(
        'yesterday',
        'namespace',
      ),
    ).resolves.toBeDefined();
    await expect(
      sourceWith(fetcher, { cache: slow, cacheReadTimeoutMs: 20 }).allocations(
        'yesterday',
        'namespace',
      ),
    ).resolves.toBeDefined();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('reads OpenCost every time when the cache is off', async () => {
    const fetcher = jest.fn(async () => answer(200));
    const source = sourceWith(fetcher);

    await source.allocations('yesterday', 'namespace');
    await source.allocations('yesterday', 'namespace');

    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('makes one OpenCost call for concurrent reads of a key that is not cached yet', async () => {
    let answerNow!: () => void;
    const held = new Promise<void>(resolve => {
      answerNow = resolve;
    });
    const fetcher = jest.fn(async () => {
      await held;
      return answer(200);
    });
    const source = sourceWith(fetcher, { cache: memoryCache() });

    const reads = [1, 2, 3].map(() => source.allocations('7d', 'namespace'));
    answerNow();
    const [first, ...others] = await Promise.all(reads);

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(others).toEqual([first, first]);
  });

  it('lets the next read ask OpenCost again after a failed read', async () => {
    const cache = memoryCache();
    const fetcher = jest
      .fn(async () => answer(200))
      .mockRejectedValueOnce(new Error('connect ECONNREFUSED'));
    const source = sourceWith(fetcher, { cache });

    await expect(source.allocations('7d', 'namespace')).rejects.toBeInstanceOf(
      CostSourceError,
    );
    await expect(source.allocations('7d', 'namespace')).resolves.toEqual({
      'shared-namespace': {
        name: 'shared-namespace',
        cpuCost: 1,
        ramCost: 1,
        totalCost: 2,
        efficiency: null,
      },
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(cache.set).toHaveBeenCalledTimes(1);
  });

  it('shares one failed read among concurrent reads, and the next read asks again', async () => {
    const fetcher = jest
      .fn(async () => answer(200))
      .mockRejectedValueOnce(new Error('connect ECONNREFUSED'));
    const source = sourceWith(fetcher, { cache: memoryCache() });

    const outcomes = await Promise.allSettled([
      source.allocations('7d', 'namespace'),
      source.allocations('7d', 'namespace'),
    ]);

    expect(outcomes.map(outcome => outcome.status)).toEqual([
      'rejected',
      'rejected',
    ]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await expect(source.allocations('7d', 'namespace')).resolves.toBeDefined();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  describe('timeout and cache lifetime', () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('gives an OpenCost read 45 seconds before it gives up', async () => {
      const timeout = jest.spyOn(AbortSignal, 'timeout');

      await sourceWith(jest.fn(async () => answer(200))).allocations(
        '7d',
        'namespace',
      );

      expect(timeout).toHaveBeenCalledWith(45_000);
    });

    it('keeps a 7-day read for an hour, so an app published later that day is counted', async () => {
      let now = Date.parse('2026-12-27T10:00:00Z');
      const fetcher = jest.fn(async () => answer(200));
      const source = sourceWith(fetcher, {
        cache: expiringCache(() => now),
        now: () => now,
        cacheTtlMs: DAY_TTL_MS,
      });

      await source.allocations('7d', 'namespace');
      now = Date.parse('2026-12-27T10:59:00Z');
      await source.allocations('7d', 'namespace');
      expect(fetcher).toHaveBeenCalledTimes(1);

      now = Date.parse('2026-12-27T11:00:01Z');
      await source.allocations('7d', 'namespace');
      expect(fetcher).toHaveBeenCalledTimes(2);
    });

    it('keeps yesterday for the configured TTL, past the first hour', async () => {
      let now = Date.parse('2026-12-27T10:00:00Z');
      const fetcher = jest.fn(async () => answer(200));
      const source = sourceWith(fetcher, {
        cache: expiringCache(() => now),
        now: () => now,
        cacheTtlMs: DAY_TTL_MS,
      });

      await source.allocations('yesterday', 'namespace');
      now = Date.parse('2026-12-27T13:00:00Z');
      await source.allocations('yesterday', 'namespace');

      expect(fetcher).toHaveBeenCalledTimes(1);
    });
  });
});
