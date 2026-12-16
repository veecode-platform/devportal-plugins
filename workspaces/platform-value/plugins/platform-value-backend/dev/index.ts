import { createBackend } from '@backstage/backend-defaults';
import { mockServices } from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';

// Development backend for this plugin; `yarn start` runs it on port 7007.
// Auth is mocked, so every request is made as the mock signed-in user and needs
// no token. The routes, under /api/platform-value, are:
//
//   GET  /health                       no credentials needed
//   GET  /summary?days=N               the period, the measures and each source's status
//   GET  /measures/:id/series?days=N   one measure, one reading per day
//   GET  /time-saved?days=N            total time saved, templates and runs
//   POST /collect                      starts a collection now and answers 202

const backend = createBackend();

backend.add(mockServices.auth.factory());
backend.add(mockServices.httpAuth.factory());

backend.add(
  catalogServiceMock.factory({
    entities: [
      {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'sample',
          title: 'Sample Component',
        },
        spec: {
          type: 'service',
        },
      },
    ],
  }),
);

backend.add(import('../src'));

backend.start();
