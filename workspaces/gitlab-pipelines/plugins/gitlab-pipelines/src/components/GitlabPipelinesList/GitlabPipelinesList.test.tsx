import { act, fireEvent, render, screen } from '@testing-library/react';
import { EntityProvider } from '@backstage/plugin-catalog-react';
import { errorApiRef, identityApiRef } from '@backstage/core-plugin-api';
import { translationApiRef } from '@backstage/core-plugin-api/alpha';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import { mockApis, TestApiProvider } from '@backstage/test-utils';
import { JobDto, PipelineDto } from '@veecode-platform/gitlab-pipelines-common';
import { gitlabPipelinesApiRef } from '../../api';
import { GitlabPipelinesList } from './GitlabPipelinesList';

// Each test draws the whole table, which takes seconds on a busy machine.
jest.setTimeout(20_000);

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

const otherEntity = {
  ...entity,
  metadata: {
    ...entity.metadata,
    name: 'crate',
    annotations: { 'gitlab.com/project-slug': 'g/crate' },
  },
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

const errorApi = { post: jest.fn(), error$: jest.fn() };

function renderListAs(
  ownershipEntityRefs: string[],
  api = {},
  { shownEntity = entity, denied = [] as string[] } = {},
) {
  const identityApi = mockApis.identity({
    userEntityRef: 'user:default/signed-in',
    ownershipEntityRefs,
  });
  const permissionApi = mockApis.permission({
    authorize: ({ permission }) =>
      denied.includes(permission.name)
        ? AuthorizeResult.DENY
        : AuthorizeResult.ALLOW,
  });
  const pipelinesApi = { ...gitlabApi, ...api };
  const pageOf = (shown: typeof entity) => (
    <TestApiProvider
      apis={[
        [identityApiRef, identityApi],
        [gitlabPipelinesApiRef, pipelinesApi],
        [errorApiRef, errorApi],
        [permissionApiRef, permissionApi],
        [translationApiRef, mockApis.translation()],
      ]}
    >
      <EntityProvider entity={shown}>
        <GitlabPipelinesList />
      </EntityProvider>
    </TestApiProvider>
  );
  const list = render(pageOf(shownEntity));
  // The entity page of the catalog changes the entity and keeps the table.
  const moveToOtherEntity = () => list.rerender(pageOf(otherEntity));
  return { ...list, moveToOtherEntity };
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

describe('GitlabPipelinesList actions and permissions', () => {
  const TRIGGER = 'gitlab.pipeline.trigger';
  const PLAY = 'gitlab.pipeline.play';
  const CANCEL = 'gitlab.pipeline.cancel';

  const job = (id: number, name: string, status: JobDto['status']): JobDto => ({
    id,
    name,
    stage: 'deploy',
    status,
    manual: status === 'manual',
    allowFailure: false,
    webUrl: `https://gitlab.example.com/g/box/-/jobs/${id}`,
    startedAt: null,
    finishedAt: null,
  });
  const listJobs = async () => [
    job(1, 'approve', 'manual'),
    job(2, 'unit', 'failed'),
    job(3, 'e2e', 'running'),
  ];

  // usePermission keeps an answer per permission and entity, also from one test
  // to the next, so each case has an entity of its own.
  let cases = 0;
  const renderCase = async (
    denied: string[],
    status: PipelineDto['status'],
    owner = 'group:default/team-a',
  ) => {
    cases += 1;
    const name = `box-${cases}`;
    renderListAs(
      [owner],
      { listJobs, listPipelines: async () => [{ ...pipeline, status }] },
      {
        shownEntity: { ...entity, metadata: { ...entity.metadata, name } },
        denied,
      },
    );
    await screen.findByText('All Pipelines');
    fireEvent.click(await screen.findByTitle('Show pipeline jobs'));
    await screen.findByText('approve');
    // Lets the answers of the permission API arrive.
    await act(async () => {});
  };
  const shownActions = () => ({
    run: !!screen.queryByText('Run Pipeline'),
    cancelPipeline: !!screen.queryByText('Cancel Pipeline'),
    play: !!screen.queryByLabelText('play'),
    retry: !!screen.queryByLabelText('retry'),
    cancel: !!screen.queryByLabelText('cancel'),
  });

  it('offers every action to an owner who holds the three permissions', async () => {
    await renderCase([], 'failed');
    expect(shownActions()).toEqual({
      run: true,
      cancelPipeline: false,
      play: true,
      retry: true,
      cancel: true,
    });
  });

  it('offers no Run Pipeline to an owner without the trigger permission', async () => {
    await renderCase([TRIGGER], 'failed');
    expect(shownActions()).toEqual({
      run: false,
      cancelPipeline: false,
      play: true,
      retry: true,
      cancel: true,
    });
  });

  it('offers no play and no retry of a job to an owner without the play permission', async () => {
    await renderCase([PLAY], 'running');
    expect(shownActions()).toEqual({
      run: false,
      cancelPipeline: true,
      play: false,
      retry: false,
      cancel: true,
    });
  });

  it('offers no cancel to an owner without the cancel permission', async () => {
    await renderCase([CANCEL], 'running');
    expect(shownActions()).toEqual({
      run: false,
      cancelPipeline: false,
      play: true,
      retry: true,
      cancel: false,
    });
  });

  it.each(['failed', 'running'] as const)(
    'offers no action on a %s pipeline to a non-owner who holds the permissions',
    async status => {
      await renderCase([], status, 'group:default/team-b');
      expect(Object.values(shownActions())).not.toContain(true);
    },
  );
});

describe('GitlabPipelinesList texts', () => {
  const owner = ['group:default/team-a'];
  // The empty state waits two seconds before it shows.
  const afterTheWait = { timeout: 4000 };

  beforeEach(() => errorApi.post.mockClear());

  it('keeps the pipelines when a promise is rejected elsewhere in the page', async () => {
    renderListAs(owner);
    await screen.findByText('All Pipelines');
    act(() => {
      window.dispatchEvent(
        Object.assign(new Event('unhandledrejection'), {
          reason: new Error('from another card'),
        }),
      );
    });
    expect(screen.getByText('All Pipelines')).toBeInTheDocument();
  });

  it('shows the error of a pipeline that cannot be drawn', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation();
    renderListAs(owner, {
      listPipelines: async () => [{ ...pipeline, createdAt: undefined }],
    });
    expect(
      await screen.findByText(
        "Cannot read properties of undefined (reading 'toString')",
      ),
    ).toBeInTheDocument();
    consoleError.mockRestore();
  });

  it('says that no pipelines were found, and nothing else, for a project without any', async () => {
    renderListAs(owner, { listPipelines: async () => [] });
    expect(
      await screen.findByText('No pipelines found', {}, afterTheWait),
    ).toBeInTheDocument();
    expect(
      screen.getByText('GitLab returned no pipelines.'),
    ).toBeInTheDocument();
  });

  it('shows the error, and no empty state, when the pipelines cannot be read', async () => {
    renderListAs(owner, {
      listPipelines: async () => {
        throw new Error('GitLab request failed with status 500');
      },
    });
    expect(
      await screen.findByText('Error: GitLab request failed with status 500'),
    ).toBeInTheDocument();
    await act(() => new Promise(resolve => setTimeout(resolve, 2100)));
    expect(screen.queryByText('No pipelines found')).not.toBeInTheDocument();
  });

  it('reports the error of the branches and keeps the pipelines', async () => {
    renderListAs(owner, {
      listBranches: async () => {
        throw new Error('no branches');
      },
    });
    expect(await screen.findByText('All Pipelines')).toBeInTheDocument();
    expect(errorApi.post).toHaveBeenCalledWith(new Error('no branches'));
  });

  it('shows the pipelines of the next entity when the page moves to it', async () => {
    const { moveToOtherEntity } = renderListAs(owner, {
      listPipelines: async (entityRef: string) => [
        { ...pipeline, id: entityRef === 'resource:default/box' ? 101 : 202 },
      ],
    });
    expect(await screen.findByText('101')).toBeInTheDocument();
    moveToOtherEntity();
    expect(await screen.findByText('202')).toBeInTheDocument();
    expect(screen.queryByText('101')).not.toBeInTheDocument();
  });
});
