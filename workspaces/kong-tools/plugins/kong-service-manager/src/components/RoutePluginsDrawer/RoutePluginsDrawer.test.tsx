import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockUseTranslation } from '../../test-utils/mockTranslations';
import { RoutePluginsDrawer } from './RoutePluginsDrawer';
import type {
  AssociatedPluginsResponse,
  PluginPerCategory,
  RouteResponse,
} from '@veecode-platform/backstage-plugin-kong-service-manager-common';

const mockRoute: RouteResponse = {
  id: 'route-1',
  name: 'my-route',
  protocols: ['http'],
  methods: ['GET'],
  hosts: null,
  paths: ['/api'],
  headers: null,
  https_redirect_status_code: 426,
  regex_priority: 0,
  strip_path: true,
  path_handling: 'v0',
  preserve_host: false,
  request_buffering: true,
  response_buffering: true,
  tags: null,
  service: { id: 'svc-1' },
  created_at: 1700000000,
  updated_at: 1700000000,
};

const routePlugin: AssociatedPluginsResponse = {
  id: 'plugin-1',
  name: 'rate-limiting',
  enabled: true,
  config: { minute: 60 },
  protocols: ['http'],
  tags: null,
  created_at: 1700000000,
  service: null,
  route: { id: 'route-1' },
  consumer: null,
};

const availablePlugins: PluginPerCategory[] = [
  { category: 'traffic-control', plugins: [{ name: 'rate-limiting', slug: 'rate-limiting', associated: true }] },
];

let mockEntity: {
  kind: string;
  metadata: { name: string; namespace?: string; annotations?: Record<string, string> };
} = {
  kind: 'Component',
  metadata: { name: 'my-service', annotations: { 'gitlab.com/project-slug': 'team/my-service' } },
};

const mockFetchRouteAssociatedPlugins = jest.fn();
const mockFetchAvailablePlugins = jest.fn();
const mockRemoveRoutePlugin = jest.fn();
const mockFetchPromotions = jest.fn();
const mockRefreshPromotions = jest.fn();
const mockRefreshRouteAssociatedPlugins = jest.fn();
const mockFetchInstances = jest.fn();
const mockFetchPromotionCapabilities = jest.fn();
const mockPreviewPromotion = jest.fn();
const mockPromotePlugin = jest.fn();
const mockDiscardPromotion = jest.fn();
const mockPreviewDemotion = jest.fn();
const mockDemotePlugin = jest.fn();

let mockPromotionsByPluginId: Record<string, unknown[]> = {};
let mockRouteAssociatedPlugins: AssociatedPluginsResponse[] = [routePlugin];
let mockPromotionCapabilities: { helm: { available: boolean; path: string; error?: string }; editInCode?: boolean } | null = null;
let mockKongInstances: Array<{ id: string; apiBaseUrl: string; defaultTags?: string[] }> = [];
const mockFetchPluginFields = jest.fn();
const mockAddPluginToRoute = jest.fn();
const mockEditRoutePlugin = jest.fn();
const mockClearError = jest.fn();
let mockPluginFields: unknown = null;

jest.mock('@backstage/plugin-catalog-react', () => ({
  useEntity: () => ({ entity: mockEntity }),
}));

jest.mock('../../hooks/useTranslation', () => ({
  useTranslation: mockUseTranslation,
}));

jest.mock('../../context/KongServiceManagerContext', () => ({
  useKongServiceManager: () => ({
    state: {
      routeAssociatedPlugins: mockRouteAssociatedPlugins,
      availablePlugins,
      loading: false,
      instance: 'default',
      serviceName: 'my-service',
      promotionsByPluginId: mockPromotionsByPluginId,
      kongInstances: mockKongInstances,
      promotionCapabilities: mockPromotionCapabilities,
      pluginFields: mockPluginFields,
      pluginFieldsKey: 'default:rate-limiting',
    },
    fetchRouteAssociatedPlugins: mockFetchRouteAssociatedPlugins,
    fetchAvailablePlugins: mockFetchAvailablePlugins,
    removeRoutePlugin: mockRemoveRoutePlugin,
    fetchPromotions: mockFetchPromotions,
    refreshPromotions: mockRefreshPromotions,
    refreshRouteAssociatedPlugins: mockRefreshRouteAssociatedPlugins,
    fetchInstances: mockFetchInstances,
    fetchPromotionCapabilities: mockFetchPromotionCapabilities,
    previewPromotion: mockPreviewPromotion,
    promotePlugin: mockPromotePlugin,
    discardPromotion: mockDiscardPromotion,
    previewDemotion: mockPreviewDemotion,
    demotePlugin: mockDemotePlugin,
    // PluginConfigDrawer's dependencies — the code-mode edit-in-code instance
    // mounted inside RoutePluginsDrawer (issue #135) shares this same mocked
    // context, so it needs these even though most tests here never open it.
    fetchPluginFields: mockFetchPluginFields,
    addPluginToRoute: mockAddPluginToRoute,
    editRoutePlugin: mockEditRoutePlugin,
    addPluginToService: jest.fn(),
    editServicePlugin: jest.fn(),
    clearError: mockClearError,
  }),
}));

describe('RoutePluginsDrawer', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockEntity = {
      kind: 'Component',
      metadata: { name: 'my-service', annotations: { 'gitlab.com/project-slug': 'team/my-service' } },
    };
    mockPromotionsByPluginId = {};
    mockRouteAssociatedPlugins = [routePlugin];
    mockPromotionCapabilities = { helm: { available: true, path: 'helm' } };
    mockKongInstances = [];
    // parseConfigFields only reads the top-level 'config' field's own
    // `fields` array — this mirrors the real Kong schema shape.
    mockPluginFields = { fields: [{ config: { type: 'record', fields: [{ minute: { type: 'number' } }] } }] };
    mockPreviewPromotion.mockResolvedValue({ files: [], normalizedConfig: {} });
  });

  it('fetches promotion history for each associated route plugin when opened', () => {
    render(
      <RoutePluginsDrawer
        open
        route={mockRoute}
        onClose={jest.fn()}
        onEnablePlugin={jest.fn()}
        onEditPlugin={jest.fn()}
        canPromote
      />,
    );

    expect(mockFetchPromotions).toHaveBeenCalledWith(
      'route-1',
      'plugin-1',
      'rate-limiting',
    );
  });

  it('polls an in-flight promotion without refetching history on every associated-list refresh', () => {
    jest.useFakeTimers();
    mockPromotionsByPluginId = {
      'plugin-1': [
        {
          id: 1,
          instance: 'default',
          serviceName: 'my-service',
          routeId: 'route-1',
          pluginType: 'rate-limiting',
          state: 'applying',
          mrRef: 'https://gitlab.example.com/team/my-service/-/merge_requests/1',
          requesterRef: 'user:default/alice',
          createdAt: '2026-09-01T00:00:00.000Z',
          updatedAt: '2026-09-01T00:00:00.000Z',
        },
      ],
    };

    try {
      const view = render(
        <RoutePluginsDrawer
          open
          route={mockRoute}
          onClose={jest.fn()}
          onEnablePlugin={jest.fn()}
          onEditPlugin={jest.fn()}
          canPromote
        />,
      );
      const initialFetchCount = mockFetchPromotions.mock.calls.length;

      // A parent render creates a fresh associated-plugin array in the mock,
      // just like a silent refresh does. The ID-keyed effect must not issue a
      // second foreground history request.
      view.rerender(
        <RoutePluginsDrawer
          open
          route={mockRoute}
          onClose={jest.fn()}
          onEnablePlugin={jest.fn()}
          onEditPlugin={jest.fn()}
          canPromote
        />,
      );
      expect(mockFetchPromotions).toHaveBeenCalledTimes(initialFetchCount);

      act(() => {
        jest.advanceTimersByTime(5000);
      });
      expect(mockRefreshPromotions).toHaveBeenCalledWith(
        'route-1',
        'plugin-1',
        'rate-limiting',
      );
      expect(mockRefreshRouteAssociatedPlugins).toHaveBeenCalledWith('route-1');
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps polling a delete record after the KIC removes the plugin from the associated list', () => {
    jest.useFakeTimers();
    mockPromotionsByPluginId = {
      'plugin-1': [
        {
          id: 1,
          instance: 'default',
          serviceName: 'my-service',
          routeId: 'route-1',
          pluginType: 'rate-limiting',
          state: 'applying',
          mode: 'delete',
          mrRef: 'https://gitlab.example.com/team/my-service/-/merge_requests/1',
          requesterRef: 'user:default/alice',
          createdAt: '2026-09-01T00:00:00.000Z',
          updatedAt: '2026-09-01T00:00:00.000Z',
        },
      ],
    };

    try {
      const view = render(
        <RoutePluginsDrawer
          open
          route={mockRoute}
          onClose={jest.fn()}
          onEnablePlugin={jest.fn()}
          onEditPlugin={jest.fn()}
          canPromote
        />,
      );

      mockRouteAssociatedPlugins = [];
      view.rerender(
        <RoutePluginsDrawer
          open
          route={mockRoute}
          onClose={jest.fn()}
          onEnablePlugin={jest.fn()}
          onEditPlugin={jest.fn()}
          canPromote
        />,
      );

      act(() => {
        jest.advanceTimersByTime(5000);
      });
      expect(mockRefreshPromotions).toHaveBeenCalledWith(
        'route-1',
        'plugin-1',
        'rate-limiting',
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it('opens the review dialog and promotes with the entity ref on confirm', async () => {
    mockPromotePlugin.mockResolvedValue({ id: 1, state: 'mr-open' });
    render(
      <RoutePluginsDrawer
        open
        route={mockRoute}
        onClose={jest.fn()}
        onEnablePlugin={jest.fn()}
        onEditPlugin={jest.fn()}
        canPromote
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: /Promote to code/i }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/rate-limiting/)).toBeInTheDocument();

    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: /Promote to code/i })).toBeEnabled(),
    );
    await userEvent.click(within(dialog).getByRole('button', { name: /Promote to code/i }));
    expect(mockPromotePlugin).toHaveBeenCalledWith('route-1', 'plugin-1', expect.any(String), undefined);
  });

  it('disables promote and names the missing annotation when the entity has no GitLab project (pure route)', () => {
    mockEntity = { kind: 'Component', metadata: { name: 'my-service' } };
    render(
      <RoutePluginsDrawer
        open
        route={mockRoute}
        onClose={jest.fn()}
        onEnablePlugin={jest.fn()}
        onEditPlugin={jest.fn()}
        canPromote
      />,
    );

    expect(screen.getByRole('button', { name: /Promote to code/i })).toBeDisabled();
    expect(screen.getByText(/no gitlab\.com\/project-slug annotation/)).toBeInTheDocument();
  });

  it('says that the backend cannot promote before naming a missing annotation', () => {
    mockEntity = { kind: 'Component', metadata: { name: 'my-service' } };
    mockPromotionCapabilities = {
      helm: { available: false, path: 'helm', error: 'promotion is not enabled' },
    };
    render(
      <RoutePluginsDrawer
        open
        route={mockRoute}
        onClose={jest.fn()}
        onEnablePlugin={jest.fn()}
        onEditPlugin={jest.fn()}
        canPromote
      />,
    );

    expect(screen.getByText(/promotion is not enabled/)).toBeInTheDocument();
    expect(screen.queryByText(/no gitlab\.com\/project-slug annotation/)).not.toBeInTheDocument();
  });

  it('fetches promotion capabilities once when opened', () => {
    mockPromotionCapabilities = null;
    render(
      <RoutePluginsDrawer
        open
        route={mockRoute}
        onClose={jest.fn()}
        onEnablePlugin={jest.fn()}
        onEditPlugin={jest.fn()}
        canPromote
      />,
    );

    expect(mockFetchPromotionCapabilities).toHaveBeenCalledTimes(1);
  });

  it('disables promote with the backend message when helm is unavailable', () => {
    mockPromotionCapabilities = {
      helm: {
        available: false,
        path: '/opt/helm/helm',
        error: 'promotion unavailable: helm not found at "/opt/helm/helm" — the deployment must provide the helm CLI and point kong.promotion.helmPath at it (see README, "Prerequisites")',
      },
    };
    render(
      <RoutePluginsDrawer
        open
        route={mockRoute}
        onClose={jest.fn()}
        onEnablePlugin={jest.fn()}
        onEditPlugin={jest.fn()}
        canPromote
      />,
    );

    expect(screen.getByRole('button', { name: /Promote to code/i })).toBeDisabled();
    expect(screen.getByText(/helm not found at "\/opt\/helm\/helm"/)).toBeInTheDocument();
  });

  it('discards an open promotion', async () => {
    mockPromotionsByPluginId = {
      'plugin-1': [
        {
          id: 1,
          instance: 'default',
          serviceName: 'my-service',
          routeId: 'route-1',
          pluginType: 'rate-limiting',
          state: 'mr-open',
          mrRef: 'https://gitlab.example.com/team/my-service/-/merge_requests/1',
          requesterRef: 'user:default/alice',
          createdAt: '2026-09-01T00:00:00.000Z',
          updatedAt: '2026-09-01T00:00:00.000Z',
        },
      ],
    };
    mockDiscardPromotion.mockResolvedValue(undefined);

    render(
      <RoutePluginsDrawer
        open
        route={mockRoute}
        onClose={jest.fn()}
        onEnablePlugin={jest.fn()}
        onEditPlugin={jest.fn()}
        canPromote
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Discard promotion' }));
    expect(mockDiscardPromotion).toHaveBeenCalledWith('route-1', 'plugin-1');
  });

  describe('edit in code (issue #135)', () => {
    beforeEach(() => {
      mockPromotionCapabilities = { helm: { available: true, path: 'helm' }, editInCode: true };
      // Code-owned via ADR-017 (the instance carries a defaultTag the plugin
      // does not), and KIC-managed — a real code-owned plugin comes from a
      // KongPlugin CRD, so it carries the ingress-controller tag. Only then is
      // the "Edit in code" button offered (the backend W1 gate needs it).
      routePlugin.tags = ['managed-by-ingress-controller'];
      mockKongInstances = [{ id: 'default', apiBaseUrl: 'https://kong.example.com', defaultTags: ['portal-managed'] }];
    });

    afterEach(() => {
      routePlugin.tags = null;
    });

    it('opens the code form, then the review dialog, and promotes with the edited config', async () => {
      mockPromotePlugin.mockResolvedValue({ id: 1, state: 'mr-open', mode: 'code-only' });
      render(
        <RoutePluginsDrawer
          open
          route={mockRoute}
          onClose={jest.fn()}
          onEnablePlugin={jest.fn()}
          onEditPlugin={jest.fn()}
          canPromote
        />,
      );

      await userEvent.click(screen.getByRole('button', { name: 'Edit in code' }));
      expect(screen.getByRole('button', { name: /Review promotion/i })).toBeInTheDocument();

      const minuteField = screen.getByLabelText('config.minute');
      await userEvent.clear(minuteField);
      await userEvent.type(minuteField, '30');
      await userEvent.click(screen.getByRole('button', { name: /Review promotion/i }));

      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText(/Edit rate-limiting in code/)).toBeInTheDocument();
      await waitFor(() =>
        expect(within(dialog).getByRole('button', { name: /Promote to code/i })).toBeEnabled(),
      );
      await userEvent.click(within(dialog).getByRole('button', { name: /Promote to code/i }));

      expect(mockPromotePlugin).toHaveBeenCalledWith(
        'route-1',
        'plugin-1',
        expect.any(String),
        expect.objectContaining({ minute: 30 }),
      );
      // Edit-in-code never touches the Kong plugin CRUD endpoints.
      expect(mockEditRoutePlugin).not.toHaveBeenCalled();
      expect(mockAddPluginToRoute).not.toHaveBeenCalled();
    });

    it('hides Edit in code when the capability is off', () => {
      mockPromotionCapabilities = { helm: { available: true, path: 'helm' }, editInCode: false };
      render(
        <RoutePluginsDrawer
          open
          route={mockRoute}
          onClose={jest.fn()}
          onEnablePlugin={jest.fn()}
          onEditPlugin={jest.fn()}
          canPromote
        />,
      );

      expect(screen.queryByRole('button', { name: 'Edit in code' })).not.toBeInTheDocument();
    });

    it('opens the removal dialog and demotes the code-owned plugin on confirm (issue #3)', async () => {
      mockPreviewDemotion.mockResolvedValue({
        files: [
          {
            path: 'chart/templates/kongplugin-rate-limiting.yaml',
            content: 'apiVersion: configuration.konghq.com/v1\nkind: KongPlugin\n',
          },
        ],
        normalizedConfig: {},
      });
      mockDemotePlugin.mockResolvedValue({ id: 1, state: 'mr-open', mode: 'delete' });

      render(
        <RoutePluginsDrawer
          open
          route={mockRoute}
          onClose={jest.fn()}
          onEnablePlugin={jest.fn()}
          onEditPlugin={jest.fn()}
          canPromote
          onRemovalOpened={jest.fn()}
        />,
      );

      await userEvent.click(screen.getByRole('button', { name: 'Remove from code' }));

      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText(/Remove rate-limiting from code/)).toBeInTheDocument();
      // The file that would be removed is shown.
      expect(within(dialog).getByText(/kongplugin-rate-limiting\.yaml/)).toBeInTheDocument();

      await waitFor(() =>
        expect(within(dialog).getByRole('button', { name: /Remove from code/i })).toBeEnabled(),
      );
      await userEvent.click(within(dialog).getByRole('button', { name: /Remove from code/i }));

      expect(mockDemotePlugin).toHaveBeenCalledWith('route-1', 'plugin-1', expect.any(String));
      // Delete-in-code never touches the Kong plugin CRUD endpoints.
      expect(mockRemoveRoutePlugin).not.toHaveBeenCalled();
    });
  });
});
