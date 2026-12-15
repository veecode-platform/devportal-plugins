import type { ComponentType, ReactNode } from 'react';
import { act, screen } from '@testing-library/react';
import { renderInTestApp } from '@backstage/test-utils';
import { ADOPTION_INSIGHTS_PAGE, AdoptionTab } from './AdoptionTab';

const MODULE_KEY = `${ADOPTION_INSIGHTS_PAGE.scope}#${ADOPTION_INSIGHTS_PAGE.module}`;
const WAIT_MS = 20 * 1000;

// Stands in for the remote module container. Like the real ScalprumComponent
// (LoadModule renders `Component ? <Component/> : fallback`), a loaded module
// without the requested export renders the fallback and never fails.
const mockExposedModules: Record<string, Record<string, ComponentType>> = {};

jest.mock('@scalprum/react-core', () => {
  const { createElement } = jest.requireActual('react');
  return {
    ScalprumComponent: ({
      scope,
      module,
      importName,
      fallback,
    }: {
      scope: string;
      module: string;
      importName: string;
      fallback: ReactNode;
    }) => {
      const Component = mockExposedModules[`${scope}#${module}`]?.[importName];
      return Component ? createElement(Component) : fallback;
    },
  };
});

describe('AdoptionTab', () => {
  afterEach(() => {
    delete mockExposedModules[MODULE_KEY];
    jest.useRealTimers();
  });

  it('renders the Adoption Insights page when the module exports it', async () => {
    mockExposedModules[MODULE_KEY] = {
      [ADOPTION_INSIGHTS_PAGE.importName]: () => <p>Adoption Insights page</p>,
    };

    await renderInTestApp(<AdoptionTab />);

    expect(
      await screen.findByText('Adoption Insights page'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Adoption Insights is not available'),
    ).not.toBeInTheDocument();
  });

  it('says Adoption Insights is not available when the loaded module lacks the page export', async () => {
    jest.useFakeTimers();
    mockExposedModules[MODULE_KEY] = {};

    await renderInTestApp(<AdoptionTab />);

    await act(async () => {
      jest.advanceTimersByTime(WAIT_MS - 1);
    });
    expect(
      screen.queryByText('Adoption Insights is not available'),
    ).not.toBeInTheDocument();

    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(
      screen.getByText('Adoption Insights is not available'),
    ).toBeInTheDocument();
  });
});
