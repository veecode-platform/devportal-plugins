import { createApp } from '@backstage/app-defaults';
import { AppRouter } from '@backstage/core-app-api';
import { createApiFactory } from '@backstage/core-plugin-api';
import { mockApis } from '@backstage/test-utils';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import {
  pendingChangesApiRef,
  PendingChangesClient,
  type PendingChangesApi,
} from '../../api';
import { pendingChangesTranslations } from '../../translations';
import { PendingChangesButton } from './PendingChangesButton';

const INSTALL = 'oci://quay.io/example/first:1.0.0!example-plugin-first';
const REMOVAL = 'oci://quay.io/example/second:1.0.0!example-plugin-second';

const renderButton = (
  api: PendingChangesApi,
  language: string = 'en',
  resources = [pendingChangesTranslations],
  pollingIntervalMs = 0,
) => {
  const app = createApp({
    apis: [createApiFactory(pendingChangesApiRef, api)],
    __experimentalTranslations: {
      availableLanguages: ['en', 'de', 'es', 'fr', 'it', 'ja', 'pt'],
      defaultLanguage: language,
      resources,
    },
  });
  const Root = app.createRoot(
    <AppRouter>
      <div data-testid="header">
        <PendingChangesButton pollingIntervalMs={pollingIntervalMs} />
      </div>
    </AppRouter>,
  );
  return render(<Root />);
};

const pending = (
  pendingInstalls: string[],
  pendingRemovals: string[] = [],
): PendingChangesApi => ({
  getPendingChanges: async () => ({
    count: pendingInstalls.length + pendingRemovals.length,
    pendingInstalls,
    pendingRemovals,
    failedInstalls: [],
  }),
});

describe('PendingChangesButton', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it.each([
    [
      'en',
      '2 pending changes will take effect after restart',
      ['Pending install', 'Pending removal', 'Go to Marketplace'],
    ],
    [
      'de',
      '2 ausstehende Änderungen werden nach dem Neustart wirksam',
      ['Installation ausstehend', 'Entfernung ausstehend', 'Zum Marketplace'],
    ],
    [
      'es',
      '2 cambios pendientes se aplicarán tras el reinicio',
      ['Instalación pendiente', 'Eliminación pendiente', 'Ir a Marketplace'],
    ],
    [
      'fr',
      '2 modifications en attente prendront effet après le redémarrage',
      [
        'Installation en attente',
        'Suppression en attente',
        'Accéder à Marketplace',
      ],
    ],
    [
      'it',
      '2 modifiche in sospeso avranno effetto dopo il riavvio',
      ['Installazione in sospeso', 'Rimozione in sospeso', 'Vai a Marketplace'],
    ],
    [
      'ja',
      '保留中の変更 2 件は再起動後に有効になります',
      ['インストール保留中', '削除保留中', 'Marketplace に移動'],
    ],
    [
      'pt',
      '2 mudanças pendentes terão efeito após o reinício',
      ['Instalação pendente', 'Remoção pendente', 'Ir para o Marketplace'],
    ],
  ])('shows its texts in %s', async (language, summary, texts) => {
    renderButton(pending([INSTALL], [REMOVAL]), language);

    fireEvent.click(await screen.findByRole('button', { name: summary }));

    for (const text of texts) {
      expect(await screen.findByText(text)).toBeInTheDocument();
    }
  });

  it.each([
    [INSTALL, 'first'],
    ['oci://quay.io/example/example-plugin-third@sha256:accfb4d6', 'third'],
    ['oci://registry.example:5000/example-plugin-fourth:2.0.0', 'fourth'],
    ['./dynamic-plugins/dist/example-plugin-fifth-dynamic', 'fifth'],
    ['@example/example-plugin-sixth@1.0.0', 'sixth'],
  ])('names %s as %s', async (pkg, name) => {
    renderButton(pending([pkg]));

    fireEvent.click(
      await screen.findByRole('button', {
        name: '1 pending change will take effect after restart',
      }),
    );

    expect(await screen.findByText(name)).toBeInTheDocument();
  });

  it('counts one change in the singular', async () => {
    renderButton(pending([INSTALL]));

    expect(
      await screen.findByRole('button', {
        name: '1 pending change will take effect after restart',
      }),
    ).toBeInTheDocument();
  });

  it('shows its texts in English when the app has no translations of the button', async () => {
    renderButton(pending([INSTALL]), 'fr', []);

    expect(
      await screen.findByRole('button', {
        name: '1 pending change will take effect after restart',
      }),
    ).toBeInTheDocument();
  });

  it('shows nothing when the backend refuses the request', async () => {
    const fetch = jest.fn().mockResolvedValue({ ok: false, status: 403 });
    renderButton(
      new PendingChangesClient({
        discoveryApi: mockApis.discovery(),
        fetchApi: { fetch },
      }),
    );

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(await screen.findByTestId('header')).toBeEmptyDOMElement();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    [403, 'stops', 1],
    [503, 'goes on', 3],
  ])(
    'after an answer %i it %s asking again',
    async (status, _verb, minimumCalls) => {
      const fetch = jest.fn().mockResolvedValue({ ok: false, status });
      renderButton(
        new PendingChangesClient({
          discoveryApi: mockApis.discovery(),
          fetchApi: { fetch },
        }),
        'en',
        [],
        50,
      );

      await waitFor(() =>
        expect(fetch.mock.calls.length).toBeGreaterThanOrEqual(minimumCalls),
      );
      if (status === 403) {
        await new Promise(resolve => setTimeout(resolve, 400));
        expect(fetch).toHaveBeenCalledTimes(1);
      }
    },
  );
});
