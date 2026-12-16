import type { ReactNode } from 'react';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router-dom';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/test-utils';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import { platformValueApiRef } from '../../api';
import { mockPlatformValueApi } from '../ValueTab/testHelpers';
import { PlatformValuePage } from './PlatformValuePage';

jest.mock('@scalprum/react-core', () => {
  const { createElement } = jest.requireActual('react');
  return {
    ScalprumComponent: () =>
      createElement('p', null, 'Red Hat Adoption Insights stub'),
  };
});

const EMBEDDED_STUB = 'Red Hat Adoption Insights stub';
const VALUE_SUBTITLE = 'What the platform saves, read from the systems';

function LocationProbe() {
  return <span data-testid="location">{useLocation().pathname}</span>;
}

async function renderPage(adoption?: ReactNode) {
  await renderInTestApp(
    <TestApiProvider
      apis={[
        [platformValueApiRef, mockPlatformValueApi()],
        [permissionApiRef, mockApis.permission()],
      ]}
    >
      <PlatformValuePage adoption={adoption} />
      <LocationProbe />
    </TestApiProvider>,
  );
}

describe('PlatformValuePage', () => {
  it('shows the embedded Adoption Insights page on the Adoption tab', async () => {
    await renderPage();

    expect(await screen.findByText(EMBEDDED_STUB)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Adoption' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('shows the content the app provides for the Adoption tab', async () => {
    await renderPage(<p>Page attached by the app</p>);

    expect(
      await screen.findByText('Page attached by the app'),
    ).toBeInTheDocument();
    expect(screen.queryByText(EMBEDDED_STUB)).not.toBeInTheDocument();
  });

  it('navigates to the value route and shows the Value tab', async () => {
    await renderPage();

    await userEvent.click(screen.getByRole('tab', { name: 'Value' }));

    expect(await screen.findByText(VALUE_SUBTITLE)).toBeInTheDocument();
    expect(screen.queryByText(EMBEDDED_STUB)).not.toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/value');
  });
});
