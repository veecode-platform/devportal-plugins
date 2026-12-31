import { renderInTestApp } from '@backstage/test-utils';
import { screen } from '@testing-library/react';
import de from '../../../translations/de';
import es from '../../../translations/es';
import fr from '../../../translations/fr';
import italian from '../../../translations/it';
import pt from '../../../translations/pt';
import { Notifications } from './Notifications';

jest.mock('@backstage/plugin-notifications', () => ({
  useNotificationsApi: () => ({
    loading: false,
    value: [{}, { unread: 3 }, {}],
    retry: jest.fn(),
  }),
}));

jest.mock('@backstage/plugin-signals-react', () => ({
  useSignal: () => ({ lastSignal: null }),
}));

describe('Notifications', () => {
  it('says in English how many notifications are unread', async () => {
    await renderInTestApp(<Notifications />);

    expect(
      screen.getByRole('button', { name: 'Show 3 unread notifications' }),
    ).toBeInTheDocument();
  });

  it.each([
    ['de', de],
    ['es', es],
    ['fr', fr],
    ['it', italian],
    ['pt', pt],
  ])('has the texts of the button in %s', (_language, { messages }) => {
    const texts = messages as Record<string, string>;
    expect(texts['notifications.title']).toBeTruthy();
    expect(texts['notifications.showUnread']).toContain('{{total}}');
  });
});
