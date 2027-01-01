import { ComponentType } from 'react';
import { errorApiRef } from '@backstage/core-plugin-api';
import { EntityProvider } from '@backstage/plugin-catalog-react';
import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import { ThemeProvider as StylesThemeProvider } from '@mui/styles';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { Route, Routes, useLocation } from 'react-router-dom';
import {
  GithubWorkflowsApi,
  githubWorkflowsApiRef,
  Workflows,
} from '@veecode-platform/github-workflows-common';
import { GithubWorkflowsTab } from './GithubWorkflowsTab';
import { GithubWorkflowsTabContent } from '../GitubWorkflowsContent';

// The real viewer draws no line without a measured size, which jsdom lacks.
jest.mock('@backstage/core-components', () => ({
  ...jest.requireActual('@backstage/core-components'),
  LogViewer: ({ text }: { text: string }) => <pre>{text}</pre>,
}));

const entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name: 'shop',
    namespace: 'default',
    annotations: { 'github.com/project-slug': 'example-org/shop' },
  },
};

function workflow(latestRun: Workflows['latestRun']): Workflows {
  return {
    workflow: {
      id: 1,
      name: 'Deploy',
      state: 'active',
      url: 'https://github.com/example-org/shop/actions/workflows/deploy.yml',
      path: '.github/workflows/deploy.yml',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
    latestRun,
    parameters: [],
  };
}

const run = {
  id: 77,
  name: 'Deploy',
  head_branch: 'main',
  event: 'push',
  status: 'completed',
  conclusion: 'success',
  run_started_at: '2026-01-01T00:00:00Z',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:01:00Z',
  actor: { id: 1, login: 'ana', avatar_url: '' },
  path: '.github/workflows/deploy.yml',
  head_sha: 'abcdef1234567',
  repository: { id: 1, name: 'shop', full_name: 'example-org/shop' },
};

const TAB = '/catalog/default/component/shop/ci';
const CurrentPath = () => <output>{useLocation().pathname}</output>;

async function renderTab(
  api: Partial<GithubWorkflowsApi>,
  path = '/',
  theme = createTheme(),
  Tab: ComponentType = GithubWorkflowsTab,
) {
  const errorApi = { post: jest.fn(), error$: jest.fn() };
  await renderInTestApp(
    <TestApiProvider
      apis={[
        [
          githubWorkflowsApiRef,
          {
            listBranchesFromRepo: async () => [
              { name: 'main', protected: false },
            ],
            getBranchDefaultFromRepo: async () => 'main',
            getWorkflowRunById: async () => run,
            ...api,
          } as GithubWorkflowsApi,
        ],
        [errorApiRef, errorApi],
      ]}
    >
      <EntityProvider entity={entity}>
        <CurrentPath />
        <Routes>
          <Route
            path={`${TAB}/*`}
            element={
              <ThemeProvider theme={theme}>
                {/* In the portal, makeStyles of @mui/styles finds no theme. */}
                <StylesThemeProvider theme={() => ({})}>
                  <Tab />
                </StylesThemeProvider>
              </ThemeProvider>
            }
          />
        </Routes>
      </EntityProvider>
    </TestApiProvider>,
    { routeEntries: [`${TAB}${path}`] },
  );
  return { errorApi };
}

const refuse = (permission: string) => async () => {
  throw new Error(`Not allowed: ${permission}`);
};

describe('GithubWorkflowsTab', () => {
  it('offers the run again and says why when it is refused', async () => {
    const startWorkflowRun = jest.fn(refuse('github.workflow.run'));
    const { errorApi } = await renderTab({
      listWorkflows: async () => [
        workflow({ id: 77, status: 'completed', conclusion: 'success' }),
      ],
      startWorkflowRun,
    });

    fireEvent.click(await screen.findByLabelText('Run Workflow'));

    await waitFor(() =>
      expect(errorApi.post).toHaveBeenCalledWith(
        new Error('Not allowed: github.workflow.run'),
      ),
    );
    expect(startWorkflowRun).toHaveBeenCalledTimes(1);
    expect(await screen.findByLabelText('Run Workflow')).toBeInTheDocument();
    expect(screen.getByText('Completed')).toBeInTheDocument();
  });

  it('starts a workflow that never ran', async () => {
    const startWorkflowRun = jest.fn(async () => 204);
    await renderTab({
      listWorkflows: async () => [
        workflow({ status: 'completed', conclusion: 'default' }),
      ],
      startWorkflowRun,
    });

    expect(await screen.findByText('Run Workflow')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Run Workflow'));

    await waitFor(() =>
      expect(startWorkflowRun).toHaveBeenCalledWith(
        'github.com',
        'example-org/shop',
        1,
        'main',
        {},
      ),
    );
    expect(await screen.findByLabelText('Please wait')).toBeInTheDocument();
  });

  it('starts a workflow with the values typed in the dialog', async () => {
    const startWorkflowRun = jest.fn(async () => 204);
    await renderTab({
      listWorkflows: async () => [
        {
          ...workflow({ status: 'completed', conclusion: 'default' }),
          parameters: [
            {
              name: 'version',
              description: 'Version to deploy',
              default: '1.0.0',
              required: true,
              type: 'string',
            },
          ],
        },
      ],
      startWorkflowRun,
    });

    fireEvent.click(await screen.findByLabelText('Run Workflow'));
    fireEvent.change(await screen.findByLabelText(/Version to deploy/), {
      target: { value: '2.0.0' },
    });
    fireEvent.click(screen.getByText('Submit'));

    await waitFor(() =>
      expect(startWorkflowRun).toHaveBeenCalledWith(
        'github.com',
        'example-org/shop',
        1,
        'main',
        { version: '2.0.0' },
      ),
    );
  });

  it('shows the default of a checkbox and sends the choice of the person', async () => {
    const startWorkflowRun = jest.fn(async () => 204);
    const checkbox = (name: string, value: unknown) => ({
      name,
      description: name,
      default: value as string,
      required: false,
      type: 'boolean',
    });
    await renderTab({
      listWorkflows: async () => [
        {
          ...workflow({ status: 'completed', conclusion: 'default' }),
          parameters: [
            checkbox('notify', true),
            checkbox('dry-run', 'false'),
            checkbox('verbose', undefined),
          ],
        },
      ],
      startWorkflowRun,
    });

    fireEvent.click(await screen.findByLabelText('Run Workflow'));
    expect(await screen.findByLabelText('notify')).toBeChecked();
    expect(screen.getByLabelText('dry-run')).not.toBeChecked();
    expect(screen.getByLabelText('verbose')).not.toBeChecked();
    fireEvent.click(screen.getByLabelText('notify'));
    fireEvent.click(screen.getByText('Submit'));

    await waitFor(() =>
      expect(startWorkflowRun).toHaveBeenCalledWith(
        'github.com',
        'example-org/shop',
        1,
        'main',
        { notify: false },
      ),
    );
  });

  it('keeps the run in progress and says why when the cancel is refused', async () => {
    const stopWorkflowRun = jest.fn(refuse('github.workflow.cancel'));
    const { errorApi } = await renderTab({
      listWorkflows: async () => [workflow({ id: 77, status: 'in_progress' })],
      stopWorkflowRun,
    });

    fireEvent.click(await screen.findByLabelText('Stop'));

    await waitFor(() =>
      expect(errorApi.post).toHaveBeenCalledWith(
        new Error('Not allowed: github.workflow.cancel'),
      ),
    );
    expect(screen.getByText('In progress')).toBeInTheDocument();
    expect(screen.getByLabelText('Stop')).toBeInTheDocument();
  });

  it('shows no run when its details are refused', async () => {
    const { errorApi } = await renderTab(
      {
        getWorkflowRunById: refuse('github.workflow.read'),
        listJobsForWorkflowRun: refuse('github.workflow.read'),
      },
      '/77',
    );

    expect(await screen.findByText('No Workflow Data')).toBeInTheDocument();
    expect(errorApi.post).toHaveBeenCalledWith(
      new Error('Not allowed: github.workflow.read'),
    );
  });

  it('shows no log text when the log is refused', async () => {
    const { errorApi } = await renderTab(
      {
        listJobsForWorkflowRun: async () => ({
          total_count: 1,
          jobs: [
            {
              id: 8,
              name: 'build',
              status: 'completed',
              conclusion: 'success',
              started_at: '2026-01-01T00:00:00Z',
              completed_at: '2026-01-01T00:01:00Z',
              steps: [],
            },
          ],
        }),
        downloadJobLogsForWorkflowRun: refuse('github.workflow.logs.read'),
      },
      '/77',
    );

    fireEvent.click(await screen.findByText('build'));
    fireEvent.click(await screen.findByText('Job Log'));

    await waitFor(() =>
      expect(errorApi.post).toHaveBeenCalledWith(
        new Error('Not allowed: github.workflow.logs.read'),
      ),
    );
    expect(await screen.findByText('No Values Found')).toBeInTheDocument();
  });

  it('opens the last run under the path of the tab', async () => {
    await renderTab({
      listWorkflows: async () => [
        workflow({ id: 77, status: 'completed', conclusion: 'success' }),
      ],
      listJobsForWorkflowRun: async () => ({ total_count: 0, jobs: [] }),
    });

    fireEvent.click(await screen.findByLabelText('Last run Logs...'));

    expect(await screen.findByText(`${TAB}/77`)).toBeInTheDocument();
  });

  it('opens the last run under the path of the tab from the workflow name', async () => {
    await renderTab({
      listWorkflows: async () => [
        workflow({ id: 77, status: 'completed', conclusion: 'success' }),
      ],
      listJobsForWorkflowRun: async () => ({ total_count: 0, jobs: [] }),
    });

    const link = (await screen.findByText('Deploy')).closest('a')!;
    expect(link).not.toHaveAttribute('target');
    fireEvent.click(link);

    expect(await screen.findByText(`${TAB}/77`)).toBeInTheDocument();
    expect(await screen.findByText('Open on GitHub')).toHaveAttribute(
      'href',
      'https://github.com/example-org/shop/actions/runs/77',
    );
  });

  it('shows the name of a workflow that never ran as plain text', async () => {
    await renderTab({
      listWorkflows: async () => [
        workflow({ status: 'completed', conclusion: 'default' }),
      ],
    });

    expect((await screen.findByText('Deploy')).closest('a')).toBeNull();
  });

  it.each([
    ['the new frontend system', GithubWorkflowsTabContent],
    ['./legacy', GithubWorkflowsTab],
  ])(
    'paints the run with the colors of a dark portal theme in %s',
    async (_, Tab) => {
      const theme = createTheme({
        palette: { mode: 'dark', background: { paper: '#1b1d21' } },
      });
      await renderTab(
        {
          listJobsForWorkflowRun: async () => ({ total_count: 0, jobs: [] }),
        },
        '/77',
        theme,
        Tab,
      );

      const back = await screen.findByLabelText('Back');
      expect(back.parentElement).toHaveStyle({ background: '#1b1d21' });
      expect(screen.getByText(/^abcdef1/)).toHaveStyle({
        color: theme.palette.primary.main,
      });
    },
  );

  it.each([
    [
      'the address that GitHub gives',
      'https://ghe.example.com/example-org/shop',
      'https://ghe.example.com/example-org/shop/commit/abcdef1234567',
    ],
    [
      'the host of the entity when GitHub gives no address',
      undefined,
      'https://github.com/example-org/shop/commit/abcdef1234567',
    ],
  ])('links the commit to %s', async (_, html_url, href) => {
    await renderTab(
      {
        getWorkflowRunById: async () => ({
          ...run,
          repository: { ...run.repository, html_url },
        }),
        listJobsForWorkflowRun: async () => ({ total_count: 0, jobs: [] }),
      },
      '/77',
    );

    expect((await screen.findByText(/^abcdef1/)).closest('a')).toHaveAttribute(
      'href',
      href,
    );
  });
});
