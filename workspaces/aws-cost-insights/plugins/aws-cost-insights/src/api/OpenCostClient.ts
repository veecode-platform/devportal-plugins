import { CompoundEntityRef } from '@backstage/catalog-model';
import { DiscoveryApi, FetchApi } from '@backstage/core-plugin-api';
import { errorMessageOf } from './errorMessage';

// The cluster cards read through this plugin's backend, which asks OpenCost
// itself and returns only the figures a card shows. The browser sends an entity
// reference, never a namespace or a label: the backend reads those from the
// entity, under the cost read permission.

/** The code the backend sends when this portal has no OpenCost address. */
export const OPENCOST_NOT_CONFIGURED = 'opencost-not-configured';

/** One workload's cost. A figure the cluster did not report is null, never zero. */
export interface ClusterAllocation {
  name: string;
  cpuCost: number | null;
  ramCost: number | null;
  totalCost: number | null;
  /** The share of the allocated resources that was used, from 0 to 1. */
  efficiency: number | null;
}

export interface YesterdayClusterSpend {
  window: 'yesterday';
  spend: number | null;
  /** The average efficiency of the workloads that cost something, from 0 to 1. */
  efficiency: number | null;
}

/** The entity's 7-day cost. A null allocation means the cluster has no row for it. */
export interface EntityClusterCost {
  window: '7d';
  allocation: ClusterAllocation | null;
}

export class ClusterCostError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'ClusterCostError';
    this.status = status;
    this.code = code;
  }
}

/** True when this portal has no OpenCost address, so the card says the cost is off. */
export function isClusterCostOff(error: unknown): boolean {
  return (
    error instanceof ClusterCostError && error.code === OPENCOST_NOT_CONFIGURED
  );
}

/** True when the caller may not read this cost: the card asks for the permission. */
export function isClusterCostForbidden(error: unknown): boolean {
  return error instanceof ClusterCostError && error.status === 403;
}

async function getJson<T>(
  discoveryApi: DiscoveryApi,
  fetchApi: FetchApi,
  path: string,
): Promise<T> {
  const baseUrl = await discoveryApi.getBaseUrl('cost-insights-aws');
  const response = await fetchApi.fetch(`${baseUrl}/${path}`);

  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {
      error?: unknown;
      code?: string;
    };
    throw new ClusterCostError(
      response.status,
      errorMessageOf(body.error, response.statusText),
      body.code,
    );
  }

  return (await response.json()) as T;
}

/** Yesterday's spend of the whole cluster. Needs the cost read permission. */
export function fetchYesterdayClusterSpend(
  discoveryApi: DiscoveryApi,
  fetchApi: FetchApi,
): Promise<YesterdayClusterSpend> {
  return getJson<YesterdayClusterSpend>(
    discoveryApi,
    fetchApi,
    'v1/cluster-cost/yesterday',
  );
}

/** The 7-day cluster cost of one entity, read by the backend from the entity itself. */
export function fetchEntityClusterCost(
  discoveryApi: DiscoveryApi,
  fetchApi: FetchApi,
  entityRef: CompoundEntityRef,
): Promise<EntityClusterCost> {
  const entity = [entityRef.namespace, entityRef.kind, entityRef.name]
    .map(encodeURIComponent)
    .join('/');
  return getJson<EntityClusterCost>(
    discoveryApi,
    fetchApi,
    `v1/cluster-cost/entity/${entity}`,
  );
}
