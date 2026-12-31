import { configApiRef } from '@backstage/core-plugin-api';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/test-utils';
import { screen } from '@testing-library/react';
import { aboutApiRef } from '../../api';
import { NfsAboutPage } from '../NfsAboutPage';
import { DefaultAboutPage } from './DefaultAboutPage';

const info = {
  operatingSystem: 'host-1: Linux 6.1.0 - linux/x64',
  resourceUtilization: 'Memory: 4096/16384MB - Load: 0.50/0.30/0.20',
  nodeJsVersion: 'v22.0.0',
  backstageVersion: '1.52.0',
  devportalVersion: '3.1.0',
};

const renderPage = (AboutPage: () => JSX.Element, about?: object) =>
  renderInTestApp(
    <TestApiProvider
      apis={[
        [configApiRef, mockApis.config({ data: { about } as any })],
        [aboutApiRef, { getInfo: async () => info }],
      ]}
    >
      <AboutPage />
    </TestApiProvider>,
  );

describe.each([
  ['DefaultAboutPage', DefaultAboutPage],
  ['NfsAboutPage', NfsAboutPage],
])('%s', (_name, AboutPage) => {
  it.each([
    ['is not set', undefined],
    [
      'has an item',
      {
        support: {
          items: [{ title: 'Handbook', url: 'https://handbook.example.com' }],
        },
      },
    ],
  ])('has the Support tab when about.support.items %s', async (_, about) => {
    await renderPage(AboutPage, about);

    expect(await screen.findByText('v22.0.0')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Support' })).toBeInTheDocument();
  });

  it('has only the Info tab when about.support.items is empty', async () => {
    await renderPage(AboutPage, { support: { items: [] } });

    expect(await screen.findByText('v22.0.0')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Info' })).toBeInTheDocument();
    expect(
      screen.queryByRole('tab', { name: 'Support' }),
    ).not.toBeInTheDocument();
  });
});
