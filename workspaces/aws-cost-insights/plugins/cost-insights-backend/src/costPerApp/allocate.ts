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

export type Micros = number & { readonly unit: 'usd-micros' };

export function toMicros(usd: number): Micros {
  return Math.round(usd * 1_000_000) as Micros;
}

export function fromMicros(micros: Micros): number {
  return micros / 1_000_000;
}

export function compareKeys(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}

export function sumMicros(values: readonly Micros[]): Micros {
  return values.reduce((sum, value) => (sum + value) as Micros, 0 as Micros);
}

/**
 * Divides a total among keys in proportion to their weights. The parts add up
 * to the total exactly: each key takes the whole part of its share, and the
 * leftover micros go one each to the keys with the largest fractional parts,
 * ties broken by key name. When no key has a positive weight the result is
 * empty, so the caller keeps the total as not assigned.
 */
export function splitByWeight(
  total: Micros,
  weights: Readonly<Record<string, number>>,
): Record<string, Micros> {
  const keys = Object.keys(weights).sort();

  for (const key of keys) {
    if (!Number.isFinite(weights[key]) || weights[key] < 0) {
      throw new RangeError(`Weight for ${key} must be a finite number >= 0`);
    }
  }

  const positive = keys.filter(key => weights[key] > 0);
  const weightSum = positive.reduce((sum, key) => sum + weights[key], 0);

  if (weightSum === 0) {
    return {};
  }

  const shares = positive.map(key => {
    const exact = (total * weights[key]) / weightSum;
    const whole = Math.floor(exact);
    return { key, whole, fraction: exact - whole };
  });

  const leftover = total - shares.reduce((sum, share) => sum + share.whole, 0);

  const byFractionThenKey = (
    a: (typeof shares)[number],
    b: (typeof shares)[number],
  ) => b.fraction - a.fraction || compareKeys(a.key, b.key);

  const extraKeys = new Set(
    [...shares]
      .sort(byFractionThenKey)
      .slice(0, leftover)
      .map(share => share.key),
  );

  const parts: Record<string, Micros> = {};
  for (const share of shares) {
    const extra = extraKeys.has(share.key) ? 1 : 0;
    parts[share.key] = (share.whole + extra) as Micros;
  }
  return parts;
}
