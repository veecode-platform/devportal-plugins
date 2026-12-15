import { createApiRef } from '@backstage/core-plugin-api';
import type {
  MeasureSeries,
  TimeSavedDetail,
  ValueSummary,
} from '@veecode-platform/backstage-plugin-platform-value-common';

export interface PlatformValueApi {
  getSummary(days: number): Promise<ValueSummary>;
  getSeries(measureId: string, days: number): Promise<MeasureSeries>;
  getTimeSaved(days: number): Promise<TimeSavedDetail>;
  collectNow(): Promise<void>;
}

export const platformValueApiRef = createApiRef<PlatformValueApi>({
  id: 'plugin.platform-value.service',
});
