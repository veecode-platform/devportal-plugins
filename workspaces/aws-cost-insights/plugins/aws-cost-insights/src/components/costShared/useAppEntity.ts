import { configApiRef, useApi } from '@backstage/core-plugin-api';

/** The catalog kind and namespace of an app, in lower case as the catalog page addresses use them. */
export type AppEntity = { kind: string; namespace: string };

export function useAppEntity(): AppEntity {
  const config = useApi(configApiRef).getOptionalConfig(
    'aws.costInsights.appEntity',
  );
  const lower = (value: string) => value.toLocaleLowerCase('en-US');
  return {
    kind: lower(config?.getOptionalString('kind') ?? 'system'),
    namespace: lower(config?.getOptionalString('namespace') ?? 'default'),
  };
}
