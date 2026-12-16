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

// Front-end novo (NFS). Equivalências da fiação antiga (dynamicPlugins do values):
//   API gitlabPipelinesApiRef                                        -> ApiBlueprint
//   mountPoint entity.page.ci/cards GitlabPipelineList, if isGitlabAvailable,
//     layout gridColumn 1 / -1                                       -> EntityContentBlueprint (aba "CI", path ci)
//   mountPoint entity.page.overview/cards GitlabJobs, if isGitlabJobsAvailable,
//     layout gridColumnEnd lg span 4 / md span 6 / xs span 12        -> EntityCardBlueprint (sem layout: lacuna)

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

/** GitLab Pipelines no front-end novo (NFS). Tipo explícito: o catalog-react traz outra cópia do frontend-plugin-api (TS2742). */
const gitlabPipelinesPlugin: FrontendPlugin = createFrontendPlugin({
  pluginId: 'gitlab-pipelines',
  extensions: [gitlabPipelinesApi, gitlabPipelinesContent, gitlabJobsCard],
});

export default gitlabPipelinesPlugin;
