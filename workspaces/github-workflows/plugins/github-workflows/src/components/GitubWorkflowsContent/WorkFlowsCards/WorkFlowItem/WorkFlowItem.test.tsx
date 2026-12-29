import { convertLegacyRouteRef } from '@backstage/core-compat-api';
import { errorApiRef, RouteRef } from '@backstage/core-plugin-api';
import { renderInTestApp as renderInNewTestApp } from '@backstage/frontend-test-utils';
import { EntityProvider } from '@backstage/plugin-catalog-react';
import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import { fireEvent, screen } from '@testing-library/react';
import {
  GithubWorkflowsApi,
  githubWorkflowsApiRef,
} from '@veecode-platform/github-workflows-common';
import { useLocation } from 'react-router-dom';
import { GithubWorkflowsProvider } from '../../../../context/GithubWorkflowsProvider';
import { rootRouteRef } from '../../../../routes';
import { WorkFlowItem } from './WorkFlowItem';

const ENTITY_PAGE = '/catalog/default/component/shop';
const CurrentPath = () => <output>{useLocation().pathname}</output>;

const card = (lastRunId?: string) => (
  <TestApiProvider
    apis={[
      [githubWorkflowsApiRef, {} as GithubWorkflowsApi],
      [errorApiRef, { post: jest.fn(), error$: jest.fn() }],
    ]}
  >
    <EntityProvider
      entity={{
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: { name: 'shop', namespace: 'default' },
      }}
    >
      <CurrentPath />
      <GithubWorkflowsProvider>
        <WorkFlowItem
          id={1}
          workflowName="Deploy"
          status="completed"
          conclusion="success"
          lastRunId={lastRunId}
        />
      </GithubWorkflowsProvider>
    </EntityProvider>
  </TestApiProvider>
);

describe('WorkFlowItem', () => {
  it('opens the last run in the tab of the plugin', async () => {
    await renderInTestApp(card('77'), {
      routeEntries: [ENTITY_PAGE],
      mountedRoutes: {
        [`${ENTITY_PAGE}/ci`]: rootRouteRef,
      },
    });

    fireEvent.click(screen.getByText('Deploy'));

    expect(await screen.findByText(`${ENTITY_PAGE}/ci/77`)).toBeInTheDocument();
  });

  it('opens the last run at /ci-cd when no tab has the route', async () => {
    await renderInTestApp(card('77'), { routeEntries: [ENTITY_PAGE] });

    fireEvent.click(screen.getByText('Deploy'));

    expect(
      await screen.findByText(`${ENTITY_PAGE}/ci-cd/77`),
    ).toBeInTheDocument();
  });

  it('stays on the page when the workflow never ran', async () => {
    await renderInTestApp(card(), { routeEntries: [ENTITY_PAGE] });

    fireEvent.click(screen.getByText('Deploy'));

    expect(await screen.findByText(ENTITY_PAGE)).toBeInTheDocument();
  });

  it('opens the last run in the tab of the new frontend system', async () => {
    renderInNewTestApp(card('77'), {
      initialRouteEntries: [ENTITY_PAGE],
      mountedRoutes: {
        [`${ENTITY_PAGE}/github-workflows`]: convertLegacyRouteRef(
          rootRouteRef as RouteRef,
        ),
      },
    } as any);

    fireEvent.click(await screen.findByText('Deploy'));

    expect(
      await screen.findByText(`${ENTITY_PAGE}/github-workflows/77`),
    ).toBeInTheDocument();
  });
});
