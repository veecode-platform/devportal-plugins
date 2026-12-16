import { createApiRef } from '@backstage/core-plugin-api';
import type {
  CollectionReport,
  ValueOverview,
} from '@veecode-platform/backstage-plugin-platform-value-common';

export interface PlatformValueApi {
  getOverview(days: number): Promise<ValueOverview>;
  getCollection(): Promise<CollectionReport>;
  collectNow(): Promise<void>;
}

export const platformValueApiRef = createApiRef<PlatformValueApi>({
  id: 'plugin.platform-value.service',
});
