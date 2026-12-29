import { render, screen } from '@testing-library/react';
import { EntityProvider } from '@backstage/plugin-catalog-react';
import { errorApiRef, identityApiRef } from '@backstage/core-plugin-api';
import { translationApiRef } from '@backstage/core-plugin-api/alpha';
import { mockApis, TestApiProvider } from '@backstage/test-utils';
import { PipelineDto } from '@veecode-platform/gitlab-pipelines-common';
import { gitlabPipelinesApiRef } from '../../api';
import { GitlabPipelinesList } from './GitlabPipelinesList';

const entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name: 'box',
    namespace: 'default',
    annotations: { 'gitlab.com/project-slug': 'g/box' },
  },
  spec: { type: 'vm', owner: 'group:default/team-a' },
  relations: [{ type: 'ownedBy', targetRef: 'group:default/team-a' }],
};

const pipeline: PipelineDto = {
  id: 1,
  projectId: 9,
  ref: 'main',
  sha: 'a',
  status: 'failed',
  source: 'push',
  webUrl: 'https://gitlab.example.com/g/box/-/pipelines/1',
  createdAt: '2026-09-10T12:00:00.000Z',
  updatedAt: '2026-09-10T12:00:00.000Z',
};

const gitlabApi = {
  listBranches: async () => [{ name: 'main', default: true, protected: true }],
  listPipelines: async () => [pipeline],
  listTeardowns: async () => [],
  listJobs: async () => [],
};

function renderListAs(ownershipEntityRefs: string[]) {
  return render(
    <TestApiProvider
      apis={[
        [
          identityApiRef,
          mockApis.identity({
            userEntityRef: 'user:default/signed-in',
            ownershipEntityRefs,
          }),
        ],
        [gitlabPipelinesApiRef, gitlabApi],
        [errorApiRef, { post: jest.fn() }],
        [translationApiRef, mockApis.translation()],
      ]}
    >
      <EntityProvider entity={entity}>
        <GitlabPipelinesList />
      </EntityProvider>
    </TestApiProvider>,
  );
}

describe('GitlabPipelinesList actions', () => {
  it('offers the pipeline action to the owner of the entity', async () => {
    renderListAs(['user:default/signed-in', 'group:default/team-a']);
    expect(await screen.findByText('Run Pipeline')).toBeInTheDocument();
  });

  it('lists the pipelines to a non-owner but offers no pipeline action', async () => {
    renderListAs(['user:default/signed-in', 'group:default/team-b']);
    expect(await screen.findByText('All Pipelines')).toBeInTheDocument();
    expect(screen.queryByText('Run Pipeline')).not.toBeInTheDocument();
    expect(screen.queryByText('Cancel Pipeline')).not.toBeInTheDocument();
  });
});
