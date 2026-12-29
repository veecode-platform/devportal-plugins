import { configApiRef } from '@backstage/core-plugin-api';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/test-utils';
import { screen } from '@testing-library/react';
import { SupportTab } from './SupportTab';

const renderTab = (about?: object) =>
  renderInTestApp(
    <TestApiProvider
      apis={[[configApiRef, mockApis.config({ data: { about } as any })]]}
    >
      <SupportTab />
    </TestApiProvider>,
  );

const linkTargets = () =>
  screen.getAllByRole('link').map(link => link.getAttribute('href'));

describe('SupportTab', () => {
  it('shows only the items of about.support.items', async () => {
    await renderTab({
      support: {
        items: [
          {
            title: 'Platform team',
            description: 'Requests about the portal',
            url: 'mailto:platform@example.com',
            icon: 'email',
          },
          { title: 'Handbook', url: 'https://handbook.example.com' },
        ],
      },
    });

    expect(linkTargets()).toEqual([
      'mailto:platform@example.com',
      'https://handbook.example.com',
    ]);
    expect(screen.getByText('Platform team')).toBeInTheDocument();
    expect(screen.getByText('Requests about the portal')).toBeInTheDocument();
    expect(screen.getByText('Handbook')).toBeInTheDocument();
  });

  it('shows an item whose icon the portal does not have', async () => {
    await renderTab({
      support: {
        items: [
          { title: 'Chat', url: 'https://chat.example.com', icon: 'unknown' },
        ],
      },
    });

    expect(linkTargets()).toEqual(['https://chat.example.com']);
  });

  it('shows the VeeCode contacts without about.support.items', async () => {
    await renderTab();

    expect(linkTargets()).toHaveLength(5);
    expect(linkTargets()).toContain('mailto:platform-sales@vee.codes');
    expect(screen.getByText('Discord')).toBeInTheDocument();
    expect(screen.getByText('Documentation')).toBeInTheDocument();
    expect(screen.getByText('Website')).toBeInTheDocument();
    expect(screen.getByText('AWS Marketplace')).toBeInTheDocument();
  });
});
