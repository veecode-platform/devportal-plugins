import type { AuditorService } from '@backstage/backend-plugin-api';
import type { AccessDependencies } from './access';
import type { AppLogsSettings } from './config';
import type { LokiClient } from './loki';
import type { StateDependencies } from './state';

export interface AppLogsDependencies
  extends Omit<AccessDependencies, 'settings'>,
    StateDependencies {
  settings: AppLogsSettings;
  loki: LokiClient;
  auditor: AuditorService;
  now: () => number;
}
