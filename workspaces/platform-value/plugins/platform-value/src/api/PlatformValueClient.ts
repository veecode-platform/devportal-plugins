import type { DiscoveryApi, FetchApi } from '@backstage/core-plugin-api';
import {
  PLATFORM_VALUE_PLUGIN_ID,
  type MeasureSeries,
  type TimeSavedDetail,
  type ValueSummary,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import type { PlatformValueApi } from './platformValueApi';

export class PlatformValueClient implements PlatformValueApi {
  private readonly discoveryApi: DiscoveryApi;
  private readonly fetchApi: FetchApi;

  constructor({
    discoveryApi,
    fetchApi,
  }: {
    discoveryApi: DiscoveryApi;
    fetchApi: FetchApi;
  }) {
    this.discoveryApi = discoveryApi;
    this.fetchApi = fetchApi;
  }

  getSummary(days: number): Promise<ValueSummary> {
    return this.getJson<ValueSummary>(`/summary?${daysQuery(days)}`);
  }

  getSeries(measureId: string, days: number): Promise<MeasureSeries> {
    return this.getJson<MeasureSeries>(
      `/measures/${encodeURIComponent(measureId)}/series?${daysQuery(days)}`,
    );
  }

  getTimeSaved(days: number): Promise<TimeSavedDetail> {
    return this.getJson<TimeSavedDetail>(`/time-saved?${daysQuery(days)}`);
  }

  async collectNow(): Promise<void> {
    await this.send('/collect', { method: 'POST' });
  }

  private async getJson<T>(path: string): Promise<T> {
    const response = await this.send(path);
    // The backend answers with the shapes in the shared common package. This
    // package declares no runtime schema library, so the body is trusted here.
    const body: unknown = await response.json();
    return body as T;
  }

  private async send(path: string, init?: RequestInit): Promise<Response> {
    const baseUrl = await this.discoveryApi.getBaseUrl(
      PLATFORM_VALUE_PLUGIN_ID,
    );
    const response = await this.fetchApi.fetch(`${baseUrl}${path}`, init);
    if (!response.ok) {
      const detail = await response.text();
      throw new Error(
        `platform-value ${init?.method ?? 'GET'} ${path} failed with status ${
          response.status
        }: ${detail}`,
      );
    }
    return response;
  }
}

function daysQuery(days: number): string {
  return new URLSearchParams({ days: String(days) }).toString();
}
