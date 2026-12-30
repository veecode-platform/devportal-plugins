import { PropsWithChildren } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { TestApiProvider } from '@backstage/test-utils';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { useCatalog } from './useCatalog';

const entity = (kind: string, name: string) => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: { name },
});

describe('useCatalog', () => {
  it('counts each kind on its own', async () => {
    const catalogApi = {
      getEntities: async () => ({
        items: [
          entity('Component', 'web'),
          entity('Component', 'worker'),
          entity('API', 'orders'),
          entity('Resource', 'database'),
          entity('System', 'shop'),
          entity('Domain', 'sales'),
          entity('Template', 'service'),
          entity('Group', 'team-a'),
          entity('User', 'user-a'),
          entity('Location', 'root'),
        ],
      }),
    };

    const { result } = renderHook(() => useCatalog(), {
      wrapper: ({ children }: PropsWithChildren<{}>) => (
        <TestApiProvider apis={[[catalogApiRef, catalogApi]]}>
          {children}
        </TestApiProvider>
      ),
    });
    await waitFor(() => expect(result.current.loading).toBe(false));

    const names = (entities: { metadata: { name: string } }[]) =>
      entities.map(({ metadata }) => metadata.name);
    expect(names(result.current.resources)).toEqual(['database']);
    expect(names(result.current.components)).toEqual(['web', 'worker']);
    expect(names(result.current.apis)).toEqual(['orders']);
  });
});
