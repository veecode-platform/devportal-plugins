import { fireEvent, screen } from '@testing-library/react';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/test-utils';
import { configApiRef } from '@backstage/core-plugin-api';
import { MockTrans, mockUseTranslation } from '../test-utils/mockTranslations';
// The dropdowns and this module import each other: it has to load first.
import './defaultMountPoints';
import { ApplicationLauncherDropdown } from '../components/HeaderDropdownComponent/ApplicationLauncherDropdown';
import { HelpDropdown } from '../components/HeaderDropdownComponent/HelpDropdown';
import dynamicConfig from '../../app-config.dynamic.yaml';

jest.mock('../hooks/useTranslation', () => ({
  useTranslation: mockUseTranslation,
}));

jest.mock('../components/Trans', () => ({
  Trans: MockTrans,
}));

// A link of a menu has the role "menuitem".
const hrefs = () =>
  Array.from(document.querySelectorAll('a'), link => link.getAttribute('href'));

describe('default menus', () => {
  it('opens the application launcher with its empty state', async () => {
    await renderInTestApp(<ApplicationLauncherDropdown />);
    fireEvent.click(screen.getByRole('button'));

    expect(
      await screen.findByText('No application links configured'),
    ).toBeInTheDocument();
    expect(hrefs()).toEqual([]);
  });

  it('opens the help menu with the support link of the configuration only', async () => {
    const config = mockApis.config({
      data: { app: { support: { url: 'https://support.example.org' } } },
    });

    await renderInTestApp(
      <TestApiProvider apis={[[configApiRef, config]]}>
        <HelpDropdown />
      </TestApiProvider>,
    );
    fireEvent.click(screen.getByRole('button'));

    expect(await screen.findByText('Support')).toBeInTheDocument();
    expect(hrefs()).toEqual(['https://support.example.org']);
  });

  it('declares no external link in the dynamic configuration', () => {
    const text = JSON.stringify(dynamicConfig);

    expect(text).toContain('ApplicationLauncherDropdown');
    expect(text).not.toMatch(/https?:/);
  });
});
