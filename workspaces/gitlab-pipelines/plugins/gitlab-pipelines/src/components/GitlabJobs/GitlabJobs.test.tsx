import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { EntityProvider } from '@backstage/plugin-catalog-react';
import { errorApiRef, identityApiRef } from '@backstage/core-plugin-api';
import { translationApiRef } from '@backstage/core-plugin-api/alpha';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import { mockApis, TestApiProvider } from '@backstage/test-utils';
import {
  PipelineDto,
  PipelineStatus,
} from '@veecode-platform/gitlab-pipelines-common';
import { gitlabPipelinesApiRef } from '../../api';
import { StatusComponent } from '../StatusComponent';
import { GitlabJobs } from './GitlabJobs';

const NO_VARIABLE = 'The gitlab.com/jobs entry has no variable';

const entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name: 'box',
    namespace: 'default',
    annotations: {
      'gitlab.com/project-slug': 'g/box',
      'gitlab.com/jobs': 'Deploy:DEPLOY,Rollback:ROLLBACK,NoVar',
    },
  },
  spec: { type: 'service', owner: 'group:default/team-a' },
  relations: [{ type: 'ownedBy', targetRef: 'group:default/team-a' }],
};

const otherEntity = {
  ...entity,
  metadata: {
    ...entity.metadata,
    name: 'crate',
    annotations: {
      'gitlab.com/project-slug': 'g/crate',
      'gitlab.com/jobs': 'Publish:PUBLISH',
    },
  },
};

const pipeline = (id: number, status: PipelineStatus): PipelineDto => ({
  id,
  projectId: 9,
  ref: 'main',
  sha: 'a',
  status,
  source: 'api',
  webUrl: `https://gitlab.example.com/g/box/-/pipelines/${id}`,
  createdAt: '2026-09-10T12:00:00.000Z',
  updatedAt: '2026-09-10T12:00:00.000Z',
});

const never = () => new Promise<any>(() => {});

function buildApi() {
  return {
    listBranches: jest.fn(async () => [
      { name: 'main', default: true, protected: true },
    ]),
    // A push started a newer pipeline than the ones of this card.
    listPipelines: jest.fn(async () => [pipeline(99, 'running')]),
    createPipeline: jest.fn(async () => pipeline(7, 'created')),
    getPipeline: jest.fn(async (_ref: string, id: number) =>
      pipeline(id, 'running'),
    ),
    cancelPipeline: jest.fn(async (_ref: string, id: number) =>
      pipeline(id, 'canceled'),
    ),
  };
}

const errorApi = { post: jest.fn(), error$: jest.fn() };

function renderCardOnly(
  api: ReturnType<typeof buildApi>,
  {
    shownEntity = entity,
    denied = [] as string[],
    owner = 'group:default/team-a',
  } = {},
) {
  const identityApi = mockApis.identity({
    userEntityRef: 'user:default/signed-in',
    ownershipEntityRefs: [owner],
  });
  const permissionApi = mockApis.permission({
    authorize: ({ permission }) =>
      denied.includes(permission.name)
        ? AuthorizeResult.DENY
        : AuthorizeResult.ALLOW,
  });
  const pageOf = (shown: typeof entity | typeof otherEntity) => (
    <TestApiProvider
      apis={[
        [identityApiRef, identityApi],
        [gitlabPipelinesApiRef, api],
        [errorApiRef, errorApi],
        [permissionApiRef, permissionApi],
        [translationApiRef, mockApis.translation() as any],
      ]}
    >
      <EntityProvider entity={shown}>
        <GitlabJobs />
      </EntityProvider>
    </TestApiProvider>
  );
  const card = render(pageOf(shownEntity));
  // The entity page of the catalog changes the entity and keeps the card.
  const moveToOtherEntity = () => card.rerender(pageOf(otherEntity));
  return { ...card, moveToOtherEntity };
}

async function renderCard(api: ReturnType<typeof buildApi>) {
  const card = renderCardOnly(api);
  await screen.findByText('Deploy');
  await screen.findAllByTitle('Run');
  return card;
}

// One entry of the card: its name, its status icon and its button.
const entry = (name: string) => screen.getByText(name).parentElement!;
const button = (name: string, title: string) =>
  within(entry(name)).queryByTitle(title);

// The number in a generated class name differs from one render to the next.
const withoutClassNumbers = (html: string) =>
  html.replace(/(makeStyles-\w+)-\d+/g, '$1');
const iconOf = (status: string) => {
  const { container, unmount } = render(
    <StatusComponent status={status} icon />,
  );
  const html = withoutClassNumbers(container.innerHTML);
  unmount();
  return html;
};
const shownIcon = (name: string) =>
  withoutClassNumbers(entry(name).firstElementChild!.outerHTML);

const wait = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });
const click = (element: Element | null) =>
  act(async () => {
    fireEvent.click(element!);
  });

describe('GitlabJobs', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    errorApi.post.mockClear();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows a status of its own for an entry that started no pipeline', async () => {
    const api = buildApi();
    await renderCard(api);
    for (const name of ['Deploy', 'Rollback', 'NoVar']) {
      expect(shownIcon(name)).toBe(iconOf('idle'));
    }
    expect(iconOf('idle')).not.toBe(iconOf('success'));
    expect(iconOf('idle')).not.toBe(iconOf('pending'));
    await wait(60_000);
    expect(api.getPipeline).not.toHaveBeenCalled();
  });

  it('disables an entry without a variable and says what is missing', async () => {
    const api = buildApi();
    await renderCard(api);
    expect(button('NoVar', 'Run')).toBeNull();
    await click(button('NoVar', NO_VARIABLE));
    expect(api.createPipeline).not.toHaveBeenCalled();
    expect(within(entry('NoVar')).getByRole('button')).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('starts a pipeline with the variable and follows it until it fails', async () => {
    const api = buildApi();
    await renderCard(api);
    await click(button('Deploy', 'Run'));
    expect(api.createPipeline).toHaveBeenCalledTimes(1);
    expect(api.createPipeline).toHaveBeenCalledWith(
      'component:default/box',
      'main',
      [{ key: 'DEPLOY', value: 'true' }],
    );
    expect(shownIcon('Deploy')).toBe(iconOf('running'));
    await wait(30_000);
    expect(shownIcon('Deploy')).toBe(iconOf('running'));

    api.getPipeline.mockImplementation(async (_ref, id) =>
      pipeline(id, 'failed'),
    );
    await wait(10_000);
    expect(shownIcon('Deploy')).toBe(iconOf('failed'));
    expect(button('Deploy', 'Run')).toBeInTheDocument();
    expect(shownIcon('Rollback')).toBe(iconOf('idle'));

    const reads = api.getPipeline.mock.calls.length;
    await wait(120_000);
    expect(api.getPipeline).toHaveBeenCalledTimes(reads);
  });

  it.each(['created', 'pending', 'preparing', 'scheduled'] as const)(
    'offers Stop, and not Run, while the pipeline is %s',
    async status => {
      const api = buildApi();
      api.getPipeline.mockImplementation(async (_ref, id) =>
        pipeline(id, status),
      );
      await renderCard(api);
      await click(button('Deploy', 'Run'));
      expect(shownIcon('Deploy')).toBe(iconOf(status));
      expect(button('Deploy', 'Run')).toBeNull();
      expect(button('Deploy', 'Stop')).toBeInTheDocument();
    },
  );

  it('offers Run, and reads no more, when the pipeline waits for a manual job', async () => {
    const api = buildApi();
    api.getPipeline.mockImplementation(async (_ref, id) =>
      pipeline(id, 'manual'),
    );
    await renderCard(api);
    await click(button('Deploy', 'Run'));
    expect(shownIcon('Deploy')).toBe(iconOf('manual'));
    expect(button('Deploy', 'Run')).toBeInTheDocument();
    await wait(60_000);
    expect(api.getPipeline).toHaveBeenCalledTimes(1);
  });

  it('stops the pipeline that the entry started, not the latest one', async () => {
    const api = buildApi();
    await renderCard(api);
    await click(button('Deploy', 'Run'));
    await click(button('Deploy', 'Stop'));
    expect(api.cancelPipeline).toHaveBeenCalledTimes(1);
    expect(api.cancelPipeline).toHaveBeenCalledWith('component:default/box', 7);
    expect(shownIcon('Deploy')).toBe(iconOf('canceled'));
  });

  it('keeps the status and reports the error when the pipeline cannot be stopped', async () => {
    const api = buildApi();
    api.cancelPipeline.mockRejectedValue(new Error('refused'));
    await renderCard(api);
    await click(button('Deploy', 'Run'));
    await click(button('Deploy', 'Stop'));
    expect(errorApi.post).toHaveBeenCalledWith(new Error('refused'));
    expect(shownIcon('Deploy')).toBe(iconOf('running'));
    expect(button('Deploy', 'Stop')).toBeInTheDocument();
  });

  it('keeps the status and offers Run again when the pipeline cannot be created', async () => {
    const api = buildApi();
    api.createPipeline.mockRejectedValue(new Error('refused'));
    await renderCard(api);
    await click(button('Deploy', 'Run'));
    expect(errorApi.post).toHaveBeenCalledWith(new Error('refused'));
    expect(shownIcon('Deploy')).toBe(iconOf('idle'));
    expect(button('Deploy', 'Run')).toBeInTheDocument();
  });

  it('offers no second Run while the first one is being sent, also after a refresh', async () => {
    const api = buildApi();
    let answer = (_: PipelineDto) => {};
    api.createPipeline.mockImplementation(
      () => new Promise(resolve => (answer = resolve)),
    );
    await renderCard(api);
    await click(button('Deploy', 'Run'));
    expect(button('Deploy', 'Run')).toBeNull();
    expect(shownIcon('Deploy')).toBe(iconOf('idle'));

    await click(screen.getByRole('button', { name: 'Refresh' }));
    await wait(1_500);
    expect(button('Deploy', 'Run')).toBeNull();

    // The answer arrives during a second refresh of the card.
    await click(screen.getByRole('button', { name: 'Refresh' }));
    await act(async () => answer(pipeline(7, 'created')));
    await wait(1_500);
    expect(shownIcon('Deploy')).toBe(iconOf('running'));
    expect(button('Deploy', 'Stop')).toBeInTheDocument();
  });

  it('follows two entries without mixing them', async () => {
    const api = buildApi();
    api.createPipeline
      .mockResolvedValueOnce(pipeline(7, 'created'))
      .mockResolvedValueOnce(pipeline(8, 'created'));
    await renderCard(api);
    await click(button('Deploy', 'Run'));
    await click(button('Rollback', 'Run'));
    api.getPipeline.mockImplementation(async (_ref, id) =>
      pipeline(id, id === 7 ? 'success' : 'failed'),
    );
    await wait(10_000);
    expect(shownIcon('Deploy')).toBe(iconOf('success'));
    expect(shownIcon('Rollback')).toBe(iconOf('failed'));
  });

  it('reads the pipeline again when the card is refreshed', async () => {
    const api = buildApi();
    api.getPipeline.mockImplementation(async (_ref, id) =>
      pipeline(id, 'manual'),
    );
    await renderCard(api);
    await click(button('Deploy', 'Run'));
    api.getPipeline.mockImplementation(async (_ref, id) =>
      pipeline(id, 'success'),
    );
    await click(screen.getByRole('button', { name: 'Refresh' }));
    await wait(1_500);
    await waitFor(() => expect(shownIcon('Deploy')).toBe(iconOf('success')));
  });

  it('keeps the last status, reports one error and asks less often while GitLab fails', async () => {
    const api = buildApi();
    await renderCard(api);
    await click(button('Deploy', 'Run'));
    api.getPipeline.mockClear();
    api.getPipeline.mockRejectedValue(new Error('unreachable'));
    for (let second = 0; second < 300; second += 10) await wait(10_000);
    expect(shownIcon('Deploy')).toBe(iconOf('running'));
    expect(errorApi.post).toHaveBeenCalledTimes(1);
    expect(errorApi.post).toHaveBeenCalledWith(new Error('unreachable'));
    expect(api.getPipeline.mock.calls.length).toBeLessThan(10);

    api.getPipeline.mockImplementation(async (_ref, id) =>
      pipeline(id, 'success'),
    );
    await wait(60_000);
    expect(shownIcon('Deploy')).toBe(iconOf('success'));
  });

  it('shows the new pipeline even when the list of pipelines never answers', async () => {
    const api = buildApi();
    api.listPipelines.mockImplementation(never);
    await renderCard(api);
    await click(button('Deploy', 'Run'));
    expect(shownIcon('Deploy')).toBe(iconOf('running'));
    await click(button('Deploy', 'Stop'));
    expect(shownIcon('Deploy')).toBe(iconOf('canceled'));
  });

  it('stops reading when the card is closed', async () => {
    const api = buildApi();
    const { unmount } = await renderCard(api);
    await click(button('Deploy', 'Run'));
    const reads = api.getPipeline.mock.calls.length;
    expect(reads).toBeGreaterThan(0);
    unmount();
    await wait(60_000);
    expect(api.getPipeline).toHaveBeenCalledTimes(reads);
  });

  it('shows the error, and stops waiting, when the branches cannot be read', async () => {
    const api = buildApi();
    api.listBranches.mockRejectedValue(new Error('no branches'));
    renderCardOnly(api);
    expect(await screen.findByText('Error: no branches')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(errorApi.post).not.toHaveBeenCalled();
  });

  it('shows the entries of the next entity after the branches of one cannot be read', async () => {
    const api = buildApi();
    api.listBranches.mockRejectedValueOnce(new Error('no branches'));
    const { moveToOtherEntity } = renderCardOnly(api);
    await screen.findByText('Error: no branches');
    moveToOtherEntity();
    expect(await screen.findByText('Publish')).toBeInTheDocument();
    expect(screen.queryByText('Error: no branches')).not.toBeInTheDocument();
  });

  it('keeps the entries and the pipeline of one entity out of the next one', async () => {
    const api = buildApi();
    const { moveToOtherEntity } = await renderCard(api);
    await click(button('Deploy', 'Run'));
    expect(button('Deploy', 'Stop')).toBeInTheDocument();
    api.getPipeline.mockClear();

    moveToOtherEntity();
    expect(await screen.findByText('Publish')).toBeInTheDocument();
    expect(screen.queryByText('Deploy')).not.toBeInTheDocument();
    await waitFor(() => expect(button('Publish', 'Run')).toBeInTheDocument());
    await wait(60_000);
    expect(api.getPipeline).not.toHaveBeenCalled();

    await click(button('Publish', 'Run'));
    expect(api.createPipeline).toHaveBeenLastCalledWith(
      'component:default/crate',
      'main',
      [{ key: 'PUBLISH', value: 'true' }],
    );
  });

  describe('and the permissions of the owner', () => {
    // usePermission keeps an answer per permission and entity, also from one
    // test to the next, so each case has an entity of its own.
    const entityNamed = (name: string) => ({
      ...entity,
      metadata: { ...entity.metadata, name },
    });

    it.each([
      ['an owner without the trigger permission', ['gitlab.pipeline.trigger']],
      [
        'an owner without the trigger and the cancel permissions',
        ['gitlab.pipeline.trigger', 'gitlab.pipeline.cancel'],
      ],
    ])('offers no button to %s', async (_, denied) => {
      renderCardOnly(buildApi(), {
        shownEntity: entityNamed(`no-trigger-${denied.length}`),
        denied,
      });
      await screen.findByText('Deploy');
      await wait(0);
      for (const name of ['Deploy', 'Rollback', 'NoVar']) {
        expect(within(entry(name)).queryByRole('button')).toBeNull();
      }
    });

    it('offers no button to a non-owner who holds the permissions', async () => {
      renderCardOnly(buildApi(), {
        shownEntity: entityNamed('not-owned'),
        owner: 'group:default/team-b',
      });
      await screen.findByText('Deploy');
      await wait(0);
      expect(within(entry('Deploy')).queryByRole('button')).toBeNull();
    });

    it('offers no Stop without the cancel permission, and follows the pipeline to its end', async () => {
      const api = buildApi();
      renderCardOnly(api, {
        shownEntity: entityNamed('no-cancel'),
        denied: ['gitlab.pipeline.cancel'],
      });
      await screen.findByText('Deploy');
      await screen.findAllByTitle('Run');
      await click(button('Deploy', 'Run'));
      expect(shownIcon('Deploy')).toBe(iconOf('running'));
      expect(within(entry('Deploy')).queryByRole('button')).toBeNull();

      api.getPipeline.mockImplementation(async (_ref, id) =>
        pipeline(id, 'success'),
      );
      await wait(10_000);
      expect(shownIcon('Deploy')).toBe(iconOf('success'));
      expect(button('Deploy', 'Run')).toBeInTheDocument();
    });
  });
});
