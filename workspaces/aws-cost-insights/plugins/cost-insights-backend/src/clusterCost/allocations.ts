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

import { Entity } from '@backstage/catalog-model';

export const SELECTOR_ANNOTATION = 'backstage.io/kubernetes-label-selector';
export const NAMESPACE_ANNOTATION = 'backstage.io/kubernetes-namespace';
export const ID_ANNOTATION = 'backstage.io/kubernetes-id';

/**
 * The annotations that choose which OpenCost row an entity reads. The owner of
 * an entity can edit them, so an owner's read never depends on them.
 */
export const COST_ANNOTATIONS: readonly string[] = [
  SELECTOR_ANNOTATION,
  NAMESPACE_ANNOTATION,
  ID_ANNOTATION,
];

// Exactly one `key=value` or `key==value`. Inequality, set-based and multi-term
// selectors do not match, so they keep the namespace rules.
const SINGLE_EQUALITY =
  /^\s*([A-Za-z0-9][-A-Za-z0-9_./]*)\s*==?\s*([A-Za-z0-9][-A-Za-z0-9_.]*)\s*$/;

/** One workload's cost as the cluster cards show it. A figure OpenCost did not report is null, never zero. */
export type ClusterAllocation = {
  name: string;
  cpuCost: number | null;
  ramCost: number | null;
  totalCost: number | null;
  /** The share of the allocated resources that was used, from 0 to 1. */
  efficiency: number | null;
};

/** Which OpenCost row an entity reads: a label value, or a namespace candidate. */
export type CostTarget =
  | { kind: 'label'; label: string; value: string }
  | { kind: 'namespace'; candidates: string[] };

export function parseLabelEquality(
  selector: string | undefined,
): { key: string; value: string } | null {
  const match = selector?.match(SINGLE_EQUALITY);
  return match ? { key: match[1], value: match[2] } : null;
}

export function aggregateOf(target: CostTarget): string {
  return target.kind === 'label' ? `label:${target.label}` : 'namespace';
}

/**
 * The row an entity reads, with the rules the cluster card has always used. A
 * single equality selector names a label value and nothing else. Otherwise the
 * namespace annotation, the id annotation and the entity name are tried in that
 * order, and the first one OpenCost reports wins.
 */
export function entityTarget(entity: Entity): CostTarget {
  const annotations = entity.metadata.annotations ?? {};
  const equality = parseLabelEquality(annotations[SELECTOR_ANNOTATION]);
  if (equality) {
    return { kind: 'label', label: equality.key, value: equality.value };
  }
  const candidates = [
    annotations[NAMESPACE_ANNOTATION],
    annotations[ID_ANNOTATION],
    entity.metadata.name,
  ].filter((candidate): candidate is string => Boolean(candidate));
  return { kind: 'namespace', candidates };
}

/** True when the entity carries any annotation that chooses its OpenCost row, even an empty one. */
export function hasCostAnnotation(entity: Entity): boolean {
  const annotations = entity.metadata.annotations ?? {};
  return COST_ANNOTATIONS.some(name =>
    Object.prototype.hasOwnProperty.call(annotations, name),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finiteOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function reduceOne(
  key: string,
  raw: Record<string, unknown>,
): ClusterAllocation {
  return {
    name: typeof raw.name === 'string' ? raw.name : key,
    cpuCost: finiteOrNull(raw.cpuCost),
    ramCost: finiteOrNull(raw.ramCost),
    totalCost: finiteOrNull(raw.totalCost),
    efficiency:
      finiteOrNull(raw.totalEfficiency) ?? finiteOrNull(raw.cpuEfficiency),
  };
}

/**
 * The rows of an OpenCost allocation answer, keeping only the fields the cards
 * read. An answer without data is an empty map, which is not a measured zero.
 */
export function reduceAllocations(
  body: unknown,
): Record<string, ClusterAllocation> {
  const data = isRecord(body) ? body.data : undefined;
  const rows = Array.isArray(data) ? data[0] : undefined;
  if (!isRecord(rows)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(rows)
      .filter((entry): entry is [string, Record<string, unknown>] =>
        isRecord(entry[1]),
      )
      .map(([key, raw]) => [key, reduceOne(key, raw)]),
  );
}

/** The row for a target. Only the target's own keys are read, never inherited ones. */
export function findAllocation(
  allocations: Record<string, ClusterAllocation>,
  target: CostTarget,
): ClusterAllocation | null {
  const keys = target.kind === 'label' ? [target.value] : target.candidates;
  const key = keys.find(candidate =>
    Object.prototype.hasOwnProperty.call(allocations, candidate),
  );
  return key === undefined ? null : allocations[key];
}

export type YesterdaySpend = {
  spend: number | null;
  /** The average efficiency of the workloads that cost something, from 0 to 1. */
  efficiency: number | null;
};

/**
 * Yesterday's cluster spend. A row whose cost OpenCost did not report is left
 * out of the sum, and when no row reports one both figures are unmeasured,
 * never zero. The efficiency average leaves out the rows without a reported
 * efficiency for the same reason.
 */
export function yesterdaySpend(
  allocations: Record<string, ClusterAllocation>,
): YesterdaySpend {
  const costed = Object.values(allocations).filter(
    (row): row is ClusterAllocation & { totalCost: number } =>
      row.totalCost !== null,
  );
  if (costed.length === 0) {
    return { spend: null, efficiency: null };
  }
  const spend = costed.reduce((sum, row) => sum + row.totalCost, 0);
  const measured = costed.filter(
    (
      row,
    ): row is ClusterAllocation & { totalCost: number; efficiency: number } =>
      row.totalCost > 0 && row.efficiency !== null,
  );
  const efficiency =
    measured.length === 0
      ? null
      : measured.reduce((sum, row) => sum + row.efficiency, 0) /
        measured.length;
  return { spend, efficiency };
}
