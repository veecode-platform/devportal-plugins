import {
  ApiBlueprint,
  createFrontendPlugin,
  type FrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/frontend-plugin-api';
import {
  EntityCardBlueprint,
  EntityContentBlueprint,
} from '@backstage/plugin-catalog-react/alpha';
import { GitlabPipelinesApiClient, gitlabPipelinesApiRef } from './api';
import { isGitlabAvailable, isGitlabJobsAvailable } from './hooks';

// New frontend system (NFS). Where each part of the old wiring went (dynamicPlugins in the values):
//   API gitlabPipelinesApiRef                                        -> ApiBlueprint
//   mountPoint entity.page.ci/cards GitlabPipelineList, if isGitlabAvailable,
//     layout gridColumn 1 / -1                                       -> EntityContentBlueprint ("CI" tab, path ci)
//   mountPoint entity.page.overview/cards GitlabJobs, if isGitlabJobsAvailable,
//     layout gridColumnEnd lg span 4 / md span 6 / xs span 12        -> EntityCardBlueprint (no layout: gap)

const gitlabPipelinesApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: gitlabPipelinesApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new GitlabPipelinesApiClient({ discoveryApi, fetchApi }),
    }),
});

const gitlabPipelinesContent = EntityContentBlueprint.make({
  name: 'ci',
  params: {
    path: 'ci',
    title: 'CI',
    filter: isGitlabAvailable,
    loader: () =>
      import('./components/GitlabPipelinesList').then(m => (
        <m.GitlabPipelinesList />
      )),
  },
});

const gitlabJobsCard = EntityCardBlueprint.make({
  name: 'jobs',
  params: {
    filter: isGitlabJobsAvailable,
    loader: () =>
      import('./components/GitlabJobs').then(m => <m.GitlabJobs />),
  },
});

/** GitLab Pipelines on the new frontend system (NFS). Explicit type: catalog-react brings another copy of frontend-plugin-api (TS2742). */
const gitlabPipelinesPlugin: FrontendPlugin = createFrontendPlugin({
  pluginId: 'gitlab-pipelines',
  extensions: [gitlabPipelinesApi, gitlabPipelinesContent, gitlabJobsCard],
});

export default gitlabPipelinesPlugin;
