import { mockServices } from '@backstage/backend-test-utils';
import { reconcilePromotions } from './promotionFinalizer';
import {
  ACTIVE_PROMOTION_STATES,
  PromotionRecordRow,
  PromotionStore,
} from './promotionStore';
import { KongApiError } from './KongServiceManagerService';
import type { AssociatedPluginsResponse } from '@veecode-platform/backstage-plugin-kong-service-manager-common';

const config = { applyTimeoutMinutes: 10 };
const repo = { host: 'gitlab.example.com', projectSlug: 'group/box', projectId: 42, iid: 7 };
const logger = mockServices.logger.mock();

function row(overrides: Partial<PromotionRecordRow> = {}): PromotionRecordRow {
  return {
    id: 1,
    idempotency_key: 'key-1',
    instance: 'default',
    service_name: 'svc',
    route_id: 'route-1',
    plugin_type: 'rate-limiting',
    config_snapshot: { minute: 60 },
    state: 'draft',
    mode: 'experiment',
    mr_ref: null,
    requester_ref: 'user:default/alice',
    detail: null,
    created_at: new Date('2026-01-01T00:00:00Z'),
    updated_at: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

function fakeStore(rows: PromotionRecordRow[]): PromotionStore & { transitionCalls: Array<[number, string, any]> } {
  const transitionCalls: Array<[number, string, any]> = [];
  return {
    transitionCalls,
    async upsertDraft() { throw new Error('not used in this test'); },
    async getById() { throw new Error('not used in this test'); },
    async getByIdempotencyKey() { throw new Error('not used in this test'); },
    async getActiveByRoute() { throw new Error('not used in this test'); },
    async listByRoute() { throw new Error('not used in this test'); },
    async listActive() { return rows; },
    async transition(id, state, extra) { transitionCalls.push([id, state, extra]); },
  };
}

/** Behaves like the real store for the reconcile loop: listActive returns only non-terminal rows, and transition updates the row it names. */
function liveFakeStore(
  initial: PromotionRecordRow[],
): PromotionStore & { rows: PromotionRecordRow[] } {
  const rows = initial.map(r => ({ ...r }));
  return {
    rows,
    async upsertDraft() {
      throw new Error('not used in this test');
    },
    async getById() {
      throw new Error('not used in this test');
    },
    async getByIdempotencyKey() {
      throw new Error('not used in this test');
    },
    async getActiveByRoute() {
      throw new Error('not used in this test');
    },
    async listByRoute() {
      throw new Error('not used in this test');
    },
    async listActive() {
      return rows.filter(r => ACTIVE_PROMOTION_STATES.includes(r.state));
    },
    async transition(id, state, extra = {}) {
      const target = rows.find(r => r.id === id);
      if (!target) throw new Error(`no promotion row ${id}`);
      target.state = state;
      if (extra.detail !== undefined) target.detail = extra.detail;
      if (extra.mrRef !== undefined) target.mr_ref = extra.mrRef;
    },
  };
}

function plugin(overrides: Partial<AssociatedPluginsResponse> = {}): AssociatedPluginsResponse {
  return {
    id: 'plugin-1',
    name: 'rate-limiting',
    enabled: true,
    config: { minute: 60 },
    protocols: ['http', 'https'],
    tags: [`promotion-pending:${repo.projectId}-${repo.iid}`],
    created_at: 1700000000,
    service: null,
    route: { id: 'route-1' },
    consumer: null,
    ...overrides,
  };
}

describe('reconcilePromotions', () => {
  it('never touches Kong or GitLab for a store with no active records (terminal states excluded)', async () => {
    const store = fakeStore([]);
    const gitlab: any = { getProject: jest.fn(), findOpenMergeRequest: jest.fn(), getMergeRequest: jest.fn(), hasSuccessfulDeployAtOrAfter: jest.fn() };
    const kong: any = { getRouteAssociatedPlugins: jest.fn(), removeRoutePlugin: jest.fn(), editRoutePlugin: jest.fn(), addPluginToRoute: jest.fn() };

    await reconcilePromotions({ logger, gitlab, kong, store, config });

    expect(gitlab.getProject).not.toHaveBeenCalled();
    expect(kong.getRouteAssociatedPlugins).not.toHaveBeenCalled();
    expect(store.transitionCalls).toEqual([]);
  });

  describe('draft (orphan probe, P3 handoff note 1)', () => {
    it('resumes to mr-open when GitLab already has an MR for the branch the record never recorded', async () => {
      const draft = row({ detail: JSON.stringify({ host: repo.host, projectSlug: repo.projectSlug, projectId: repo.projectId }) });
      const store = fakeStore([draft]);
      const gitlab: any = {
        getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }),
        fileExistsOnRef: jest.fn().mockResolvedValue(true),
        findOpenMergeRequest: jest.fn().mockResolvedValue({
          projectId: repo.projectId,
          iid: repo.iid,
          webUrl: 'https://gitlab.example.com/group/box/-/merge_requests/7',
          description: 'Promotes the experimental `rate-limiting` plugin on route `route-1`',
        }),
      };
      const kong: any = {};

      await reconcilePromotions({ logger, gitlab, kong, store, config });

      expect(gitlab.findOpenMergeRequest).toHaveBeenCalledWith(
        { host: repo.host, projectSlug: repo.projectSlug, projectId: repo.projectId },
        'kong-promote/rate-limiting',
      );
      expect(store.transitionCalls).toEqual([
        [1, 'mr-open', { mrRef: 'https://gitlab.example.com/group/box/-/merge_requests/7', detail: expect.any(String) }],
      ]);
      const [, , extra] = store.transitionCalls[0];
      expect(JSON.parse(extra.detail)).toEqual({ host: repo.host, projectSlug: repo.projectSlug, projectId: repo.projectId, iid: repo.iid });
    });

    it('leaves the draft alone when the open merge request belongs to another route', async () => {
      const draft = row({ detail: JSON.stringify({ host: repo.host, projectSlug: repo.projectSlug, projectId: repo.projectId }) });
      const store = fakeStore([draft]);
      const gitlab: any = {
        getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }),
        findOpenMergeRequest: jest.fn().mockResolvedValue({
          projectId: repo.projectId,
          iid: repo.iid,
          webUrl: 'mr-url',
          description: 'Promotes the experimental `rate-limiting` plugin on route `route-2`',
        }),
      };
      await reconcilePromotions({ logger, gitlab, kong: {} as any, store, config });
      expect(gitlab.findOpenMergeRequest).toHaveBeenCalled();
      expect(store.transitionCalls).toEqual([]);
    });

    it('leaves a genuinely still-drafting record untouched when no MR exists yet', async () => {
      const draft = row({ detail: JSON.stringify({ host: repo.host, projectSlug: repo.projectSlug, projectId: repo.projectId }) });
      const store = fakeStore([draft]);
      const gitlab: any = {
        getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }),
        fileExistsOnRef: jest.fn().mockResolvedValue(true),
        findOpenMergeRequest: jest.fn().mockResolvedValue(undefined),
      };
      await reconcilePromotions({ logger, gitlab, kong: {} as any, store, config });
      expect(store.transitionCalls).toEqual([]);
    });

    it('leaves a draft with no repo coordinates alone (repo not resolved yet)', async () => {
      const draft = row({ detail: null });
      const store = fakeStore([draft]);
      const gitlab: any = { getProject: jest.fn(), findOpenMergeRequest: jest.fn() };
      await reconcilePromotions({ logger, gitlab, kong: {} as any, store, config });
      expect(gitlab.getProject).not.toHaveBeenCalled();
      expect(gitlab.findOpenMergeRequest).not.toHaveBeenCalled();
      expect(store.transitionCalls).toEqual([]);
    });
  });

  describe('mr-open', () => {
    const detail = JSON.stringify({ host: repo.host, projectSlug: repo.projectSlug, projectId: repo.projectId, iid: repo.iid });

    it('stays put while the MR is still opened', async () => {
      const record = row({ state: 'mr-open', mr_ref: 'mr-url', detail });
      const store = fakeStore([record]);
      const gitlab: any = {
        getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }),
        fileExistsOnRef: jest.fn().mockResolvedValue(true),
        getMergeRequest: jest.fn().mockResolvedValue({ state: 'opened', mergedAt: null }),
      };
      await reconcilePromotions({ logger, gitlab, kong: {} as any, store, config });
      expect(store.transitionCalls).toEqual([]);
    });

    it('untags the experimental plugin and discards the record when the MR is closed unmerged', async () => {
      const record = row({ state: 'mr-open', mr_ref: 'mr-url', detail });
      const store = fakeStore([record]);
      const gitlab: any = {
        getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }),
        fileExistsOnRef: jest.fn().mockResolvedValue(true),
        getMergeRequest: jest.fn().mockResolvedValue({ state: 'closed', mergedAt: null }),
        findOpenMergeRequest: jest.fn().mockResolvedValue(undefined),
        deleteBranch: jest.fn().mockResolvedValue(undefined),
      };
      const kong: any = {
        getRouteAssociatedPlugins: jest.fn().mockResolvedValue([plugin()]),
        editRoutePlugin: jest.fn().mockResolvedValue(undefined),
      };

      await reconcilePromotions({ logger, gitlab, kong, store, config });

      expect(kong.editRoutePlugin).toHaveBeenCalledWith('default', 'route-1', 'plugin-1', { tags: [] });
      // The promotion branch goes with the MR, so the next promote of this type starts fresh (ADR-022).
      expect(gitlab.deleteBranch).toHaveBeenCalledWith(
        expect.objectContaining({ host: repo.host, projectSlug: repo.projectSlug }),
        'kong-promote/rate-limiting',
      );
      expect(store.transitionCalls).toEqual([[1, 'discarded', undefined]]);
    });

    it('closed MR: keeps the branch when another MR is already open on it — it belongs to a newer promotion (ADR-022 hardening)', async () => {
      const record = row({ state: 'mr-open', mr_ref: 'mr-url', detail });
      const store = fakeStore([record]);
      const gitlab: any = {
        getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }),
        fileExistsOnRef: jest.fn().mockResolvedValue(true),
        getMergeRequest: jest.fn().mockResolvedValue({ state: 'closed', mergedAt: null }),
        findOpenMergeRequest: jest.fn().mockResolvedValue({ projectId: 1, iid: 99, webUrl: 'newer', description: '' }),
        deleteBranch: jest.fn(),
      };
      const kong: any = {
        getRouteAssociatedPlugins: jest.fn().mockResolvedValue([plugin()]),
        editRoutePlugin: jest.fn().mockResolvedValue(undefined),
      };

      await reconcilePromotions({ logger, gitlab, kong, store, config });

      expect(gitlab.deleteBranch).not.toHaveBeenCalled();
      expect(store.transitionCalls).toEqual([[1, 'discarded', undefined]]);
    });

    it('closed MR: still discards when the branch delete fails (best-effort, ADR-022)', async () => {
      const record = row({ state: 'mr-open', mr_ref: 'mr-url', detail });
      const store = fakeStore([record]);
      const gitlab: any = {
        getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }),
        fileExistsOnRef: jest.fn().mockResolvedValue(true),
        getMergeRequest: jest.fn().mockResolvedValue({ state: 'closed', mergedAt: null }),
        findOpenMergeRequest: jest.fn().mockResolvedValue(undefined),
        deleteBranch: jest.fn().mockRejectedValue(new Error('403 forbidden')),
      };
      const kong: any = {
        getRouteAssociatedPlugins: jest.fn().mockResolvedValue([plugin()]),
        editRoutePlugin: jest.fn().mockResolvedValue(undefined),
      };

      await reconcilePromotions({ logger, gitlab, kong, store, config });

      expect(store.transitionCalls).toEqual([[1, 'discarded', undefined]]);
    });

    it('deletes the experimental plugin and parks in awaiting-deploy once the MR is merged (ADR-020)', async () => {
      const record = row({ state: 'mr-open', mr_ref: 'mr-url', detail });
      const store = fakeStore([record]);
      const gitlab: any = {
        getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }),
        fileExistsOnRef: jest.fn().mockResolvedValue(true),
        getMergeRequest: jest.fn().mockResolvedValue({ state: 'merged', mergedAt: '2026-09-01T00:00:00Z' }),
      };
      const kong: any = {
        getRouteAssociatedPlugins: jest.fn().mockResolvedValue([plugin()]),
        removeRoutePlugin: jest.fn().mockResolvedValue(undefined),
      };

      await reconcilePromotions({ logger, gitlab, kong, store, config });

      expect(kong.removeRoutePlugin).toHaveBeenCalledWith('default', 'route-1', 'plugin-1');
      expect(store.transitionCalls).toHaveLength(1);
      const [id, state, extra] = store.transitionCalls[0];
      expect([id, state]).toEqual([1, 'awaiting-deploy']);
      const parsed = JSON.parse(extra.detail);
      expect(parsed).toMatchObject({ ...repo, mergedAt: '2026-09-01T00:00:00Z' });
      expect(typeof parsed.parkedSince).toBe('string');
      expect(typeof parsed.experimentRemovedAt).toBe('string');
    });

    it('parks anyway when the experimental plugin is already gone (crash between the delete and the transition)', async () => {
      const record = row({ state: 'mr-open', mr_ref: 'mr-url', detail });
      const store = fakeStore([record]);
      const gitlab: any = {
        getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }),
        fileExistsOnRef: jest.fn().mockResolvedValue(true),
        getMergeRequest: jest.fn().mockResolvedValue({ state: 'merged', mergedAt: '2026-09-01T00:00:00Z' }),
      };
      const kong: any = {
        getRouteAssociatedPlugins: jest.fn().mockResolvedValue([]),
        removeRoutePlugin: jest.fn(),
      };

      await reconcilePromotions({ logger, gitlab, kong, store, config });

      expect(kong.removeRoutePlugin).not.toHaveBeenCalled();
      expect(store.transitionCalls).toHaveLength(1);
      expect(store.transitionCalls[0][1]).toBe('awaiting-deploy');
    });

    it('deadlock guard: the code-owned plugin can only be created after the merge deletes the experiment', async () => {
      const record = row({ state: 'mr-open', mr_ref: 'mr-url', detail });
      const store = fakeStore([record]);
      const gitlab: any = {
        getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }),
        fileExistsOnRef: jest.fn().mockResolvedValue(true),
        getMergeRequest: jest.fn().mockResolvedValue({ state: 'merged', mergedAt: '2026-09-01T00:00:00Z' }),
      };

      // Models Kong's real one-instance-per-(type,route) constraint: the
      // controller's own plugin can only be created once the experimental
      // one is gone — which is why the delete happens at merge, before CI
      // deploys the chart (ADR-020).
      let experimentalDeleted = false;
      const kong: any = {
        getRouteAssociatedPlugins: jest.fn().mockImplementation(async () => (experimentalDeleted ? [] : [plugin()])),
        removeRoutePlugin: jest.fn().mockImplementation(async () => {
          experimentalDeleted = true;
        }),
      };

      await reconcilePromotions({ logger, gitlab, kong, store, config });

      expect(kong.removeRoutePlugin).toHaveBeenCalledWith('default', 'route-1', 'plugin-1');
      expect(experimentalDeleted).toBe(true);
      expect(store.transitionCalls[0][1]).toBe('awaiting-deploy');
    });
  });

  describe('code-only (issue #135) — never touches Kong for a write', () => {
    const detail = JSON.stringify({ host: repo.host, projectSlug: repo.projectSlug, projectId: repo.projectId, iid: repo.iid });

    it('discards a closed MR without calling editRoutePlugin (no tag to remove)', async () => {
      const record = row({ state: 'mr-open', mode: 'code-only', mr_ref: 'mr-url', detail });
      const store = fakeStore([record]);
      const gitlab: any = {
        getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }),
        // Registered service (catalog-info.yaml present) — the teardown probe
        // #137 added runs for every tick before handleMrOpen dispatches.
        fileExistsOnRef: jest.fn().mockResolvedValue(true),
        getMergeRequest: jest.fn().mockResolvedValue({ state: 'closed', mergedAt: null }),
      };
      const kong: any = { getRouteAssociatedPlugins: jest.fn(), editRoutePlugin: jest.fn(), removeRoutePlugin: jest.fn() };

      await reconcilePromotions({ logger, gitlab, kong, store, config });

      expect(kong.getRouteAssociatedPlugins).not.toHaveBeenCalled();
      expect(kong.editRoutePlugin).not.toHaveBeenCalled();
      expect(store.transitionCalls).toEqual([[1, 'discarded', undefined]]);
    });

    it('parks a merged MR in awaiting-deploy without calling removeRoutePlugin (no experiment to remove)', async () => {
      const record = row({ state: 'mr-open', mode: 'code-only', mr_ref: 'mr-url', detail });
      const store = fakeStore([record]);
      const gitlab: any = {
        getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }),
        fileExistsOnRef: jest.fn().mockResolvedValue(true),
        getMergeRequest: jest.fn().mockResolvedValue({ state: 'merged', mergedAt: '2026-09-01T00:00:00Z' }),
      };
      const kong: any = { getRouteAssociatedPlugins: jest.fn(), removeRoutePlugin: jest.fn() };

      await reconcilePromotions({ logger, gitlab, kong, store, config });

      expect(kong.getRouteAssociatedPlugins).not.toHaveBeenCalled();
      expect(kong.removeRoutePlugin).not.toHaveBeenCalled();
      expect(store.transitionCalls).toHaveLength(1);
      expect(store.transitionCalls[0][1]).toBe('awaiting-deploy');
    });

    it('aborts for teardown without calling removeRoutePlugin', async () => {
      const record = row({ state: 'mr-open', mode: 'code-only', mr_ref: 'mr-url', detail });
      const store = fakeStore([record]);
      const gitlab: any = { getProject: jest.fn().mockResolvedValue({ archived: true, defaultBranch: 'main' }) };
      const kong: any = { getRouteAssociatedPlugins: jest.fn(), removeRoutePlugin: jest.fn() };

      await reconcilePromotions({ logger, gitlab, kong, store, config });

      expect(kong.getRouteAssociatedPlugins).not.toHaveBeenCalled();
      expect(kong.removeRoutePlugin).not.toHaveBeenCalled();
      expect(store.transitionCalls[0][1]).toBe('aborted-teardown');
    });
  });

  describe('awaiting-deploy', () => {
    const detail = JSON.stringify({ ...repo, mergedAt: '2026-09-01T00:00:00Z', parkedSince: '2026-09-01T00:05:00Z' });

    it('stays parked when no successful deploy of the merge commit (or newer) exists yet', async () => {
      const record = row({ state: 'awaiting-deploy', mr_ref: 'mr-url', detail });
      const store = fakeStore([record]);
      const gitlab: any = {
        getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }),
        fileExistsOnRef: jest.fn().mockResolvedValue(true),
        hasSuccessfulDeployAtOrAfter: jest.fn().mockResolvedValue(false),
      };
      await reconcilePromotions({ logger, gitlab, kong: {} as any, store, config });
      expect(gitlab.hasSuccessfulDeployAtOrAfter).toHaveBeenCalledWith(
        expect.objectContaining(repo),
        'main',
        '2026-09-01T00:00:00Z',
      );
      expect(store.transitionCalls).toEqual([]);
    });

    it('never restores the experiment, however long the merged chart goes undeployed (ADR-020)', async () => {
      const staleParked = JSON.stringify({
        ...repo,
        mergedAt: '2026-09-01T00:00:00Z',
        parkedSince: '2026-09-01T00:05:00Z',
        experimentRemovedAt: '2026-09-01T00:05:00Z',
      });
      const record = row({ state: 'awaiting-deploy', mr_ref: 'mr-url', detail: staleParked });
      const store = fakeStore([record]);
      const gitlab: any = {
        getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }),
        fileExistsOnRef: jest.fn().mockResolvedValue(true),
        hasSuccessfulDeployAtOrAfter: jest.fn().mockResolvedValue(false),
      };
      const kong: any = { addPluginToRoute: jest.fn(), getRouteAssociatedPlugins: jest.fn() };

      await reconcilePromotions({ logger, gitlab, kong, store, config });

      expect(kong.addPluginToRoute).not.toHaveBeenCalled();
      expect(store.transitionCalls).toEqual([]);
    });

    it('advances to applying once a successful deploy exists, recording applyingSince', async () => {
      const record = row({ state: 'awaiting-deploy', mr_ref: 'mr-url', detail });
      const store = fakeStore([record]);
      const gitlab: any = {
        getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }),
        fileExistsOnRef: jest.fn().mockResolvedValue(true),
        hasSuccessfulDeployAtOrAfter: jest.fn().mockResolvedValue(true),
      };
      await reconcilePromotions({ logger, gitlab, kong: {} as any, store, config });
      expect(store.transitionCalls).toHaveLength(1);
      const [id, state, extra] = store.transitionCalls[0];
      expect([id, state]).toEqual([1, 'applying']);
      const parsed = JSON.parse(extra.detail);
      expect(parsed).toMatchObject(repo);
      expect(typeof parsed.applyingSince).toBe('string');
    });
  });

  describe('applying', () => {
    function applyingRow(overrides: Partial<PromotionRecordRow> = {}, applyingSince = new Date().toISOString()): PromotionRecordRow {
      return row({
        state: 'applying',
        mr_ref: 'mr-url',
        detail: JSON.stringify({ ...repo, mergedAt: '2026-09-01T00:00:00Z', applyingSince }),
        ...overrides,
      });
    }

    it('happy path: marks codified once the KIC-owned plugin matches the snapshot, deleting nothing (ADR-020)', async () => {
      const record = applyingRow();
      const store = fakeStore([record]);
      const gitlab: any = { getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }), fileExistsOnRef: jest.fn().mockResolvedValue(true) };
      const kong: any = {
        // The experiment is already gone — it was removed at merge.
        getRouteAssociatedPlugins: jest
          .fn()
          .mockResolvedValue([plugin({ id: 'plugin-2', tags: ['managed-by-ingress-controller'], config: { minute: 60 } })]),
        removeRoutePlugin: jest.fn(),
      };

      await reconcilePromotions({ logger, gitlab, kong, store, config });

      expect(kong.removeRoutePlugin).not.toHaveBeenCalled();
      expect(store.transitionCalls).toEqual([[1, 'codified', undefined]]);
    });

    it('update case: an unconverged KIC plugin with the OLD config does not pass the equality gate', async () => {
      const record = applyingRow();
      const store = fakeStore([record]);
      const gitlab: any = { getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }), fileExistsOnRef: jest.fn().mockResolvedValue(true) };
      const kong: any = {
        // No experimental plugin left (already deleted on a prior tick); the
        // KIC plugin exists but still carries the OLD promoted value.
        getRouteAssociatedPlugins: jest.fn().mockResolvedValue([
          plugin({ id: 'plugin-2', tags: ['managed-by-ingress-controller'], config: { minute: 30 } }),
        ]),
        removeRoutePlugin: jest.fn(),
      };

      await reconcilePromotions({ logger, gitlab, kong, store, config });

      expect(kong.removeRoutePlugin).not.toHaveBeenCalled();
      expect(store.transitionCalls).toEqual([]); // not converged, and not timed out yet
    });

    it('timeout: marks failed without recreating the experimental plugin', async () => {
      const staleApplyingSince = new Date(Date.now() - 20 * 60_000).toISOString();
      const record = applyingRow({}, staleApplyingSince);
      const store = fakeStore([record]);
      const gitlab: any = { getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }), fileExistsOnRef: jest.fn().mockResolvedValue(true) };
      const kong: any = {
        getRouteAssociatedPlugins: jest.fn().mockResolvedValue([]), // experiment removed at merge, KIC never converged
        removeRoutePlugin: jest.fn(),
        addPluginToRoute: jest.fn(),
      };

      await reconcilePromotions({ logger, gitlab, kong, store, config });

      // Recreating the experiment here would collide with the merged chart's
      // plugin on the next controller sync — that is the incident ADR-020
      // exists to prevent.
      expect(kong.addPluginToRoute).not.toHaveBeenCalled();
      expect(store.transitionCalls).toEqual([
        [1, 'failed', { detail: expect.stringContaining('did not converge') }],
      ]);
      expect(store.transitionCalls[0][2].detail).toContain('not restored');
    });

    it('does not fail before the timeout elapses', async () => {
      const record = applyingRow({}, new Date().toISOString());
      const store = fakeStore([record]);
      const gitlab: any = { getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }), fileExistsOnRef: jest.fn().mockResolvedValue(true) };
      const kong: any = {
        getRouteAssociatedPlugins: jest.fn().mockResolvedValue([]),
        removeRoutePlugin: jest.fn(),
        addPluginToRoute: jest.fn(),
      };
      await reconcilePromotions({ logger, gitlab, kong, store, config });
      expect(kong.addPluginToRoute).not.toHaveBeenCalled();
      expect(store.transitionCalls).toEqual([]);
    });

    // Delete-in-code (issue #3) inverts convergence: the removal is done once
    // the KIC-owned plugin has *disappeared* from the gateway.
    it('delete mode: marks codified once the KIC-owned plugin has disappeared', async () => {
      const record = applyingRow({ mode: 'delete' });
      const store = fakeStore([record]);
      const gitlab: any = { getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }), fileExistsOnRef: jest.fn().mockResolvedValue(true) };
      const kong: any = {
        // The controller reconciled the removed template off the gateway.
        getRouteAssociatedPlugins: jest.fn().mockResolvedValue([]),
        removeRoutePlugin: jest.fn(),
      };

      await reconcilePromotions({ logger, gitlab, kong, store, config });

      expect(kong.removeRoutePlugin).not.toHaveBeenCalled();
      expect(store.transitionCalls).toEqual([[1, 'codified', undefined]]);
    });

    it('delete mode: stays in applying while the KIC-owned plugin is still present', async () => {
      const record = applyingRow({ mode: 'delete' });
      const store = fakeStore([record]);
      const gitlab: any = { getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }), fileExistsOnRef: jest.fn().mockResolvedValue(true) };
      const kong: any = {
        getRouteAssociatedPlugins: jest
          .fn()
          .mockResolvedValue([plugin({ id: 'plugin-2', tags: ['managed-by-ingress-controller'], config: { minute: 60 } })]),
        removeRoutePlugin: jest.fn(),
      };

      await reconcilePromotions({ logger, gitlab, kong, store, config });

      expect(store.transitionCalls).toEqual([]); // still present, not timed out yet
    });

    it('delete mode: does not treat a same-type plugin without the KIC tag as absent', async () => {
      const record = applyingRow({ mode: 'delete' });
      const store = fakeStore([record]);
      const gitlab: any = { getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }), fileExistsOnRef: jest.fn().mockResolvedValue(true) };
      const kong: any = {
        // A tag mutation or another writer must not make a still-present
        // same-type plugin look deleted.
        getRouteAssociatedPlugins: jest.fn().mockResolvedValue([plugin({ tags: [] })]),
        removeRoutePlugin: jest.fn(),
      };

      await reconcilePromotions({ logger, gitlab, kong, store, config });

      expect(store.transitionCalls).toEqual([]);
    });

    it('delete mode: times out to failed when the plugin is still present after the deadline', async () => {
      const staleApplyingSince = new Date(Date.now() - 20 * 60_000).toISOString();
      const record = applyingRow({ mode: 'delete' }, staleApplyingSince);
      const store = fakeStore([record]);
      const gitlab: any = { getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }), fileExistsOnRef: jest.fn().mockResolvedValue(true) };
      const kong: any = {
        getRouteAssociatedPlugins: jest
          .fn()
          .mockResolvedValue([plugin({ id: 'plugin-2', tags: ['managed-by-ingress-controller'], config: { minute: 60 } })]),
        removeRoutePlugin: jest.fn(),
      };

      await reconcilePromotions({ logger, gitlab, kong, store, config });

      expect(store.transitionCalls).toHaveLength(1);
      const [id, state, extra] = store.transitionCalls[0];
      expect([id, state]).toEqual([1, 'failed']);
      expect(extra.detail).toContain('still present');
    });
  });

  describe('teardown interaction', () => {
    it('aborts the promotion and removes the leftover experimental plugin when the project is archived', async () => {
      const record = row({
        state: 'awaiting-deploy',
        mr_ref: 'mr-url',
        detail: JSON.stringify({ ...repo, mergedAt: '2026-09-01T00:00:00Z' }),
      });
      const store = fakeStore([record]);
      const gitlab: any = { getProject: jest.fn().mockResolvedValue({ archived: true, defaultBranch: 'main' }) };
      const kong: any = {
        getRouteAssociatedPlugins: jest.fn().mockResolvedValue([plugin()]),
        removeRoutePlugin: jest.fn().mockResolvedValue(undefined),
      };

      await reconcilePromotions({ logger, gitlab, kong, store, config });

      expect(kong.removeRoutePlugin).toHaveBeenCalledWith('default', 'route-1', 'plugin-1');
      expect(store.transitionCalls).toEqual([[1, 'aborted-teardown', { detail: expect.any(String) }]]);
    });

    it('aborts the promotion, closes the MR and drops the branch when the service was unregistered (catalog-info.yaml gone, ADR-023)', async () => {
      const record = row({
        state: 'mr-open',
        mr_ref: 'mr-url',
        detail: JSON.stringify({ ...repo, iid: 10, catalogInfoAtRoot: true }),
      });
      const store = fakeStore([record]);
      const gitlab: any = {
        getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }),
        fileExistsOnRef: jest.fn().mockResolvedValue(false),
        closeMergeRequest: jest.fn().mockResolvedValue(undefined),
        findOpenMergeRequest: jest.fn().mockResolvedValue(undefined),
        deleteBranch: jest.fn().mockResolvedValue(undefined),
        getMergeRequest: jest.fn(),
      };
      const kong: any = {
        getRouteAssociatedPlugins: jest.fn().mockResolvedValue([]), // route went with the helm release
        removeRoutePlugin: jest.fn(),
      };

      await reconcilePromotions({ logger, gitlab, kong, store, config });

      expect(gitlab.fileExistsOnRef).toHaveBeenCalledWith(expect.objectContaining({ projectSlug: repo.projectSlug }), 'main', 'catalog-info.yaml');
      expect(gitlab.closeMergeRequest).toHaveBeenCalledWith(expect.objectContaining({ projectSlug: repo.projectSlug }), 10);
      expect(gitlab.deleteBranch).toHaveBeenCalledWith(expect.anything(), 'kong-promote/rate-limiting');
      expect(gitlab.getMergeRequest).not.toHaveBeenCalled(); // never reaches the mr-open handler
      expect(store.transitionCalls).toEqual([[1, 'aborted-teardown', { detail: expect.stringContaining('unregistered') }]]);
    });

    it.each([
      ['had no catalog-info.yaml at its root when the promotion was opened', { catalogInfoAtRoot: false }],
      ['has no record of catalog-info.yaml from when the promotion was opened', {}],
    ])('keeps the promotion and the plugin when the project %s (PDR-029)', async (_case, extra) => {
      const record = row({ state: 'mr-open', mr_ref: 'mr-url', detail: JSON.stringify({ ...repo, ...extra }) });
      const store = fakeStore([record]);
      const gitlab: any = {
        getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }),
        fileExistsOnRef: jest.fn().mockResolvedValue(false),
        closeMergeRequest: jest.fn(),
        findOpenMergeRequest: jest.fn(),
        deleteBranch: jest.fn(),
        getMergeRequest: jest.fn().mockResolvedValue({ state: 'opened', mergedAt: null }),
      };
      const kong: any = {
        getRouteAssociatedPlugins: jest.fn().mockResolvedValue([plugin()]),
        removeRoutePlugin: jest.fn(),
      };

      await reconcilePromotions({ logger, gitlab, kong, store, config });

      expect(kong.removeRoutePlugin).not.toHaveBeenCalled();
      expect(gitlab.closeMergeRequest).not.toHaveBeenCalled();
      expect(gitlab.deleteBranch).not.toHaveBeenCalled();
      expect(store.transitionCalls).toEqual([]);
    });

    it('a draft resumed to mr-open keeps the record of catalog-info.yaml, so its later removal is still a teardown (PDR-029)', async () => {
      const store = liveFakeStore([
        row({
          detail: JSON.stringify({
            host: repo.host,
            projectSlug: repo.projectSlug,
            projectId: repo.projectId,
            catalogInfoAtRoot: true,
          }),
        }),
      ]);
      const gitlab: any = {
        getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }),
        fileExistsOnRef: jest.fn().mockResolvedValue(true),
        findOpenMergeRequest: jest.fn().mockResolvedValue({
          projectId: repo.projectId,
          iid: repo.iid,
          webUrl: 'mr-url',
          description: 'Promotes the experimental `rate-limiting` plugin on route `route-1`',
        }),
        closeMergeRequest: jest.fn().mockResolvedValue(undefined),
        deleteBranch: jest.fn().mockResolvedValue(undefined),
      };
      const kong: any = { getRouteAssociatedPlugins: jest.fn().mockResolvedValue([]) };

      await reconcilePromotions({ logger, gitlab, kong, store, config });
      expect(store.rows[0].state).toBe('mr-open');

      gitlab.fileExistsOnRef.mockResolvedValue(false);
      await reconcilePromotions({ logger, gitlab, kong, store, config });
      expect(store.rows[0].state).toBe('aborted-teardown');
    });

    it('a registered project (catalog-info.yaml present) is not a teardown', async () => {
      const record = row({ state: 'mr-open', mr_ref: 'mr-url', detail: JSON.stringify({ ...repo, iid: 10 }) });
      const store = fakeStore([record]);
      const gitlab: any = {
        getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }),
        fileExistsOnRef: jest.fn().mockResolvedValue(true),
        getMergeRequest: jest.fn().mockResolvedValue({ state: 'opened', mergedAt: null }),
      };
      const kong: any = {};

      await reconcilePromotions({ logger, gitlab, kong, store, config });

      expect(store.transitionCalls).toEqual([]);
    });

    it('a first project 404 only records the observation — GitLab masks "not authorised" as 404 (ADR-023 hardening)', async () => {
      const record = row({ state: 'mr-open', mr_ref: 'mr-url', detail: JSON.stringify({ ...repo, iid: 10 }) });
      const store = fakeStore([record]);
      const gitlab: any = {
        getProject: jest.fn().mockRejectedValue(Object.assign(new Error('gone'), { status: 404 })),
        closeMergeRequest: jest.fn(),
      };
      const kong: any = { getRouteAssociatedPlugins: jest.fn(), removeRoutePlugin: jest.fn() };

      await reconcilePromotions({ logger, gitlab, kong, store, config });

      expect(kong.removeRoutePlugin).not.toHaveBeenCalled();
      expect(gitlab.closeMergeRequest).not.toHaveBeenCalled();
      expect(store.transitionCalls).toHaveLength(1);
      const [id, state, extra] = store.transitionCalls[0];
      expect([id, state]).toEqual([1, 'mr-open']);
      expect(JSON.parse(extra.detail).projectGoneSince).toEqual(expect.any(String));
    });

    it('a project readable again clears the pending 404 observation', async () => {
      const record = row({
        state: 'mr-open',
        mr_ref: 'mr-url',
        detail: JSON.stringify({ ...repo, iid: 10, projectGoneSince: new Date(Date.now() - 60_000).toISOString() }),
      });
      const store = fakeStore([record]);
      const gitlab: any = {
        getProject: jest.fn().mockResolvedValue({ archived: false, defaultBranch: 'main' }),
        fileExistsOnRef: jest.fn().mockResolvedValue(true),
        getMergeRequest: jest.fn().mockResolvedValue({ state: 'opened', mergedAt: null }),
      };

      await reconcilePromotions({ logger, gitlab, kong: {} as any, store, config });

      expect(store.transitionCalls).toHaveLength(1);
      expect(JSON.parse(store.transitionCalls[0][2].detail).projectGoneSince).toBeUndefined();
    });

    it('a project 404 cleared earlier in a tick is not written back by the handover to awaiting-deploy', async () => {
      const store = liveFakeStore([
        row({
          state: 'mr-open',
          mr_ref: 'mr-url',
          detail: JSON.stringify({
            ...repo,
            projectGoneSince: new Date(Date.now() - 60_000).toISOString(),
          }),
        }),
      ]);
      const gitlab: any = {
        getProject: jest
          .fn()
          .mockResolvedValue({ archived: false, defaultBranch: 'main' }),
        fileExistsOnRef: jest.fn().mockResolvedValue(true),
        getMergeRequest: jest.fn().mockResolvedValue({
          state: 'merged',
          mergedAt: '2026-09-01T00:00:00Z',
        }),
      };
      const kong: any = {
        getRouteAssociatedPlugins: jest.fn().mockResolvedValue([]),
      };

      await reconcilePromotions({ logger, gitlab, kong, store, config });

      expect(store.rows[0].state).toBe('awaiting-deploy');
      expect(
        JSON.parse(store.rows[0].detail as string).projectGoneSince,
      ).toBeUndefined();
    });

    it('aborts the promotion when the project has been gone (404) for longer than the confirmation window', async () => {
      const record = row({
        state: 'mr-open',
        mr_ref: 'mr-url',
        detail: JSON.stringify({ ...repo, projectGoneSince: new Date(Date.now() - 3 * 60_000).toISOString() }),
      });
      const store = fakeStore([record]);
      const gitlab: any = { getProject: jest.fn().mockRejectedValue(Object.assign(new Error('gone'), { status: 404 })) };
      const kong: any = {
        getRouteAssociatedPlugins: jest.fn().mockResolvedValue([]), // already gone on the Kong side too
        removeRoutePlugin: jest.fn(),
      };

      await reconcilePromotions({ logger, gitlab, kong, store, config });

      expect(kong.removeRoutePlugin).not.toHaveBeenCalled();
      expect(store.transitionCalls).toEqual([[1, 'aborted-teardown', { detail: expect.any(String) }]]);
    });
  });

  it('logs and continues past a record whose reconcile step throws', async () => {
    const okRecord = row({
      id: 2,
      state: 'awaiting-deploy',
      mr_ref: 'mr-url',
      detail: JSON.stringify({ ...repo, mergedAt: '2026-09-01T00:00:00Z' }),
    });
    const failingRecord = row({
      id: 1,
      detail: JSON.stringify({ host: repo.host, projectSlug: repo.projectSlug, projectId: repo.projectId }),
    });
    const store = fakeStore([failingRecord, okRecord]);
    const gitlab: any = {
      getProject: jest.fn().mockRejectedValueOnce(new Error('transient GitLab outage')).mockResolvedValue({ archived: false, defaultBranch: 'main' }),
      fileExistsOnRef: jest.fn().mockResolvedValue(true),
      hasSuccessfulDeployAtOrAfter: jest.fn().mockResolvedValue(true),
    };

    await reconcilePromotions({ logger, gitlab, kong: {} as any, store, config });

    expect(store.transitionCalls).toEqual([[2, 'applying', expect.objectContaining({ detail: expect.any(String) })]]);
  });

  describe('a route Kong no longer has (PDR-028)', () => {
    const mrOpenDetail = JSON.stringify({
      host: repo.host,
      projectSlug: repo.projectSlug,
      projectId: repo.projectId,
      iid: repo.iid,
    });
    const routeGone = () =>
      new KongApiError('Kong API request failed: 404 Not Found', 404);
    const pastWindow = () => new Date(Date.now() - 3 * 60_000).toISOString();
    const detailOf = (store: { rows: PromotionRecordRow[] }) =>
      JSON.parse(store.rows[0].detail as string);
    const mergedMr = () => ({
      getProject: jest
        .fn()
        .mockResolvedValue({ archived: false, defaultBranch: 'main' }),
      fileExistsOnRef: jest.fn().mockResolvedValue(true),
      getMergeRequest: jest.fn().mockResolvedValue({
        state: 'merged',
        mergedAt: '2026-09-01T00:00:00Z',
      }),
    });

    it('keeps an open promotion active on the first 404 for its route, with no terminal state, and stamps the route', async () => {
      const store = liveFakeStore([
        row({ state: 'mr-open', mr_ref: 'mr-url', detail: mrOpenDetail }),
      ]);
      const tickLogger = mockServices.logger.mock();
      const kong: any = {
        getRouteAssociatedPlugins: jest.fn().mockRejectedValue(routeGone()),
      };

      await reconcilePromotions({
        logger: tickLogger,
        gitlab: mergedMr() as any,
        kong,
        store,
        config,
      });

      expect(store.rows[0].state).toBe('mr-open');
      expect(detailOf(store)).toMatchObject({
        host: repo.host,
        projectSlug: repo.projectSlug,
        iid: repo.iid,
        routeGoneSince: expect.any(String),
      });
      expect(tickLogger.warn).toHaveBeenCalledWith(
        expect.stringContaining('waiting for confirmation'),
        expect.objectContaining({ promotionId: 1 }),
      );
    });

    it('a 404 inside the window keeps the first stamp and asks Kong again on the next tick', async () => {
      const store = liveFakeStore([
        row({ state: 'mr-open', mr_ref: 'mr-url', detail: mrOpenDetail }),
      ]);
      const kong: any = {
        getRouteAssociatedPlugins: jest.fn().mockRejectedValue(routeGone()),
      };

      await reconcilePromotions({
        logger: mockServices.logger.mock(),
        gitlab: mergedMr() as any,
        kong,
        store,
        config,
      });
      const firstStamp = detailOf(store).routeGoneSince;
      await reconcilePromotions({
        logger: mockServices.logger.mock(),
        gitlab: mergedMr() as any,
        kong,
        store,
        config,
      });

      expect(store.rows[0].state).toBe('mr-open');
      expect(detailOf(store).routeGoneSince).toBe(firstStamp);
      expect(kong.getRouteAssociatedPlugins).toHaveBeenCalledTimes(2);
    });

    it('a 404 that persists past the window, with the Kong instance still listing its routes, ends an open promotion as failed, and the next tick does not call Kong for it', async () => {
      const store = liveFakeStore([
        row({
          state: 'mr-open',
          mr_ref: 'mr-url',
          detail: JSON.stringify({ ...repo, routeGoneSince: pastWindow() }),
        }),
      ]);
      const tickLogger = mockServices.logger.mock();
      const kong: any = {
        getRouteAssociatedPlugins: jest.fn().mockRejectedValue(routeGone()),
        checkRoutesReadable: jest.fn().mockResolvedValue(undefined),
      };

      await reconcilePromotions({
        logger: tickLogger,
        gitlab: mergedMr() as any,
        kong,
        store,
        config,
      });
      await reconcilePromotions({
        logger: tickLogger,
        gitlab: mergedMr() as any,
        kong,
        store,
        config,
      });

      expect(store.rows[0]).toMatchObject({
        state: 'failed',
        detail: expect.stringContaining('answered 404'),
      });
      expect(store.rows[0].detail).toContain('route-1');
      expect(kong.getRouteAssociatedPlugins).toHaveBeenCalledTimes(1);
      expect(kong.checkRoutesReadable).toHaveBeenCalledTimes(1);
      expect(kong.checkRoutesReadable).toHaveBeenCalledWith('default');
      expect(tickLogger.warn).toHaveBeenCalledTimes(1);
      expect(tickLogger.warn).toHaveBeenCalledWith(
        expect.stringContaining('route'),
        expect.objectContaining({ promotionId: 1 }),
      );
    });

    it('an applying promotion keeps waiting on the first 404 for its route', async () => {
      const store = liveFakeStore([
        row({
          state: 'applying',
          mr_ref: 'mr-url',
          detail: JSON.stringify({
            ...repo,
            mergedAt: '2026-09-01T00:00:00Z',
            applyingSince: new Date().toISOString(),
          }),
        }),
      ]);
      const gitlab: any = {
        getProject: jest
          .fn()
          .mockResolvedValue({ archived: false, defaultBranch: 'main' }),
        fileExistsOnRef: jest.fn().mockResolvedValue(true),
      };
      const kong: any = {
        getRouteAssociatedPlugins: jest.fn().mockRejectedValue(routeGone()),
      };

      await reconcilePromotions({
        logger: mockServices.logger.mock(),
        gitlab,
        kong,
        store,
        config,
      });

      expect(store.rows[0].state).toBe('applying');
      expect(detailOf(store).routeGoneSince).toEqual(expect.any(String));
    });

    it('fails an applying promotion on a 404 that persisted past the window, instead of waiting for the convergence timeout', async () => {
      const store = liveFakeStore([
        row({
          state: 'applying',
          mr_ref: 'mr-url',
          detail: JSON.stringify({
            ...repo,
            mergedAt: '2026-09-01T00:00:00Z',
            applyingSince: new Date().toISOString(),
            routeGoneSince: pastWindow(),
          }),
        }),
      ]);
      const gitlab: any = {
        getProject: jest
          .fn()
          .mockResolvedValue({ archived: false, defaultBranch: 'main' }),
        fileExistsOnRef: jest.fn().mockResolvedValue(true),
      };
      const kong: any = {
        getRouteAssociatedPlugins: jest.fn().mockRejectedValue(routeGone()),
        checkRoutesReadable: jest.fn().mockResolvedValue(undefined),
      };

      await reconcilePromotions({
        logger: mockServices.logger.mock(),
        gitlab,
        kong,
        store,
        config,
      });

      expect(kong.checkRoutesReadable).toHaveBeenCalledWith('default');
      expect(store.rows[0]).toMatchObject({
        state: 'failed',
        detail: expect.stringContaining('answered 404'),
      });
    });

    it('a 2xx on the route clears a pending 404, so a later 404 starts a new window instead of ending the promotion', async () => {
      const store = liveFakeStore([
        row({
          state: 'applying',
          mr_ref: 'mr-url',
          detail: JSON.stringify({
            ...repo,
            mergedAt: '2026-09-01T00:00:00Z',
            applyingSince: new Date().toISOString(),
            routeGoneSince: pastWindow(),
          }),
        }),
      ]);
      const gitlab: any = {
        getProject: jest
          .fn()
          .mockResolvedValue({ archived: false, defaultBranch: 'main' }),
        fileExistsOnRef: jest.fn().mockResolvedValue(true),
      };
      const kong: any = {
        getRouteAssociatedPlugins: jest
          .fn()
          .mockResolvedValueOnce([])
          .mockRejectedValueOnce(routeGone()),
      };
      const tickLogger = mockServices.logger.mock();

      await reconcilePromotions({
        logger: tickLogger,
        gitlab,
        kong,
        store,
        config,
      });
      expect(detailOf(store).routeGoneSince).toBeUndefined();

      await reconcilePromotions({
        logger: tickLogger,
        gitlab,
        kong,
        store,
        config,
      });
      expect(store.rows[0].state).toBe('applying');
      expect(
        Date.now() - Date.parse(detailOf(store).routeGoneSince),
      ).toBeLessThan(60_000);
    });

    it('a 2xx that clears the stamp in the same tick is not written back by the handover to awaiting-deploy', async () => {
      const store = liveFakeStore([
        row({
          state: 'mr-open',
          mr_ref: 'mr-url',
          detail: JSON.stringify({ ...repo, routeGoneSince: pastWindow() }),
        }),
      ]);
      const kong: any = {
        getRouteAssociatedPlugins: jest.fn().mockResolvedValue([]),
      };

      await reconcilePromotions({
        logger: mockServices.logger.mock(),
        gitlab: mergedMr() as any,
        kong,
        store,
        config,
      });

      expect(store.rows[0].state).toBe('awaiting-deploy');
      expect(detailOf(store).routeGoneSince).toBeUndefined();
    });

    it('a teardown whose route is gone past the window still closes the MR and ends aborted-teardown, not failed', async () => {
      const store = liveFakeStore([
        row({
          state: 'mr-open',
          mr_ref: 'mr-url',
          detail: JSON.stringify({ ...repo, routeGoneSince: pastWindow() }),
        }),
      ]);
      const gitlab: any = {
        getProject: jest
          .fn()
          .mockResolvedValue({ archived: true, defaultBranch: 'main' }),
        closeMergeRequest: jest.fn().mockResolvedValue(undefined),
        findOpenMergeRequest: jest.fn().mockResolvedValue(undefined),
        deleteBranch: jest.fn().mockResolvedValue(undefined),
      };
      const kong: any = {
        getRouteAssociatedPlugins: jest.fn().mockRejectedValue(routeGone()),
        checkRoutesReadable: jest.fn().mockResolvedValue(undefined),
        removeRoutePlugin: jest.fn(),
      };

      await reconcilePromotions({
        logger: mockServices.logger.mock(),
        gitlab,
        kong,
        store,
        config,
      });

      expect(kong.checkRoutesReadable).toHaveBeenCalledWith('default');
      expect(kong.removeRoutePlugin).not.toHaveBeenCalled();
      expect(gitlab.closeMergeRequest).toHaveBeenCalledWith(
        expect.anything(),
        repo.iid,
      );
      expect(store.rows[0].state).toBe('aborted-teardown');
    });

    it('a teardown waits for the 404 to persist: the MR stays open on the first tick', async () => {
      const store = liveFakeStore([
        row({ state: 'mr-open', mr_ref: 'mr-url', detail: mrOpenDetail }),
      ]);
      const gitlab: any = {
        getProject: jest
          .fn()
          .mockResolvedValue({ archived: true, defaultBranch: 'main' }),
        closeMergeRequest: jest.fn().mockResolvedValue(undefined),
        findOpenMergeRequest: jest.fn().mockResolvedValue(undefined),
        deleteBranch: jest.fn().mockResolvedValue(undefined),
      };
      const kong: any = {
        getRouteAssociatedPlugins: jest.fn().mockRejectedValue(routeGone()),
        removeRoutePlugin: jest.fn(),
      };

      await reconcilePromotions({
        logger: mockServices.logger.mock(),
        gitlab,
        kong,
        store,
        config,
      });

      expect(gitlab.closeMergeRequest).not.toHaveBeenCalled();
      expect(gitlab.deleteBranch).not.toHaveBeenCalled();
      expect(store.rows[0].state).toBe('mr-open');
      expect(detailOf(store).routeGoneSince).toEqual(expect.any(String));
    });

    it('a 404 when deleting the experimental plugin is not a missing route: the route is still there, so the next tick converges', async () => {
      const store = liveFakeStore([
        row({ state: 'mr-open', mr_ref: 'mr-url', detail: mrOpenDetail }),
      ]);
      const tickLogger = mockServices.logger.mock();
      const kong: any = {
        getRouteAssociatedPlugins: jest
          .fn()
          .mockResolvedValueOnce([plugin()])
          .mockResolvedValueOnce([]),
        removeRoutePlugin: jest.fn().mockRejectedValueOnce(routeGone()),
      };

      await reconcilePromotions({
        logger: tickLogger,
        gitlab: mergedMr() as any,
        kong,
        store,
        config,
      });
      expect(store.rows[0].state).toBe('mr-open');

      await reconcilePromotions({
        logger: tickLogger,
        gitlab: mergedMr() as any,
        kong,
        store,
        config,
      });
      expect(store.rows[0].state).toBe('awaiting-deploy');
    });

    it('a 500 from Kong is not a missing route: the record stays active and the next tick asks Kong again', async () => {
      const store = liveFakeStore([
        row({ state: 'mr-open', mr_ref: 'mr-url', detail: mrOpenDetail }),
      ]);
      const tickLogger = mockServices.logger.mock();
      const kong: any = {
        getRouteAssociatedPlugins: jest
          .fn()
          .mockRejectedValue(
            new KongApiError(
              'Kong API request failed: 500 Internal Server Error',
              500,
            ),
          ),
      };

      await reconcilePromotions({
        logger: tickLogger,
        gitlab: mergedMr() as any,
        kong,
        store,
        config,
      });
      await reconcilePromotions({
        logger: tickLogger,
        gitlab: mergedMr() as any,
        kong,
        store,
        config,
      });

      expect(store.rows[0].state).toBe('mr-open');
      expect(kong.getRouteAssociatedPlugins).toHaveBeenCalledTimes(2);
      expect(tickLogger.warn).toHaveBeenCalledWith(
        expect.stringContaining('will retry'),
        expect.objectContaining({ promotionId: 1 }),
      );
    });

    it('a project gone past the confirmation window whose route is also gone ends aborted-teardown, with one warning that names the route', async () => {
      const store = liveFakeStore([
        row({
          state: 'mr-open',
          mr_ref: 'mr-url',
          detail: JSON.stringify({
            ...repo,
            projectGoneSince: pastWindow(),
            routeGoneSince: pastWindow(),
          }),
        }),
      ]);
      const tickLogger = mockServices.logger.mock();
      const gitlab: any = {
        getProject: jest
          .fn()
          .mockRejectedValue(Object.assign(new Error('gone'), { status: 404 })),
      };
      const kong: any = {
        getRouteAssociatedPlugins: jest.fn().mockRejectedValue(routeGone()),
        checkRoutesReadable: jest.fn().mockResolvedValue(undefined),
        removeRoutePlugin: jest.fn(),
      };

      await reconcilePromotions({
        logger: tickLogger,
        gitlab,
        kong,
        store,
        config,
      });

      expect(kong.checkRoutesReadable).toHaveBeenCalledWith('default');
      expect(kong.removeRoutePlugin).not.toHaveBeenCalled();
      expect(store.rows[0].state).toBe('aborted-teardown');
      expect(tickLogger.warn).toHaveBeenCalledTimes(1);
      expect(tickLogger.warn).toHaveBeenCalledWith(
        expect.stringContaining('route'),
        expect.objectContaining({ promotionId: 1, routeId: 'route-1' }),
      );
    });

    it('lists the routes only after the window: a 404 inside it does not ask the instance for its routes', async () => {
      const store = liveFakeStore([
        row({ state: 'mr-open', mr_ref: 'mr-url', detail: mrOpenDetail }),
      ]);
      const kong: any = {
        getRouteAssociatedPlugins: jest.fn().mockRejectedValue(routeGone()),
        checkRoutesReadable: jest.fn().mockResolvedValue(undefined),
      };

      await reconcilePromotions({
        logger: mockServices.logger.mock(),
        gitlab: mergedMr() as any,
        kong,
        store,
        config,
      });

      expect(kong.checkRoutesReadable).not.toHaveBeenCalled();
      expect(store.rows[0].state).toBe('mr-open');
    });

    it.each([
      [
        'answers 404',
        new KongApiError('Kong API request failed: 404 Not Found', 404),
      ],
      [
        'answers 500',
        new KongApiError(
          'Kong API request failed: 500 Internal Server Error',
          500,
        ),
      ],
      ['does not connect', new TypeError('fetch failed')],
    ])(
      'a persisted route 404 whose route-list read %s keeps the promotion active, with no terminal state, and warns once',
      async (_case, listError) => {
        const stamp = pastWindow();
        const store = liveFakeStore([
          row({
            state: 'mr-open',
            mr_ref: 'mr-url',
            detail: JSON.stringify({ ...repo, routeGoneSince: stamp }),
          }),
        ]);
        const tickLogger = mockServices.logger.mock();
        const kong: any = {
          getRouteAssociatedPlugins: jest.fn().mockRejectedValue(routeGone()),
          checkRoutesReadable: jest.fn().mockRejectedValue(listError),
        };

        await reconcilePromotions({
          logger: tickLogger,
          gitlab: mergedMr() as any,
          kong,
          store,
          config,
        });

        expect(kong.checkRoutesReadable).toHaveBeenCalledWith('default');
        expect(store.rows[0].state).toBe('mr-open');
        expect(detailOf(store).routeGoneSince).toBe(stamp);
        expect(tickLogger.warn).toHaveBeenCalledTimes(1);
        expect(tickLogger.warn).toHaveBeenCalledWith(
          expect.stringContaining('did not list its routes'),
          expect.objectContaining({ promotionId: 1, since: stamp }),
        );
      },
    );

    it('checks the route list again on the next tick, and ends the promotion on the first tick the list answers', async () => {
      const store = liveFakeStore([
        row({
          state: 'mr-open',
          mr_ref: 'mr-url',
          detail: JSON.stringify({ ...repo, routeGoneSince: pastWindow() }),
        }),
      ]);
      const kong: any = {
        getRouteAssociatedPlugins: jest.fn().mockRejectedValue(routeGone()),
        checkRoutesReadable: jest
          .fn()
          .mockRejectedValueOnce(
            new KongApiError(
              'Kong API request failed: 500 Internal Server Error',
              500,
            ),
          )
          .mockResolvedValueOnce(undefined),
      };

      await reconcilePromotions({
        logger: mockServices.logger.mock(),
        gitlab: mergedMr() as any,
        kong,
        store,
        config,
      });
      expect(store.rows[0].state).toBe('mr-open');

      await reconcilePromotions({
        logger: mockServices.logger.mock(),
        gitlab: mergedMr() as any,
        kong,
        store,
        config,
      });
      expect(store.rows[0]).toMatchObject({
        state: 'failed',
        detail: expect.stringContaining('answered 404'),
      });
      expect(kong.checkRoutesReadable).toHaveBeenCalledTimes(2);
      expect(kong.getRouteAssociatedPlugins).toHaveBeenCalledTimes(2);
    });

    it('a teardown whose route is gone past the window waits while the instance does not list its routes: the MR stays open and the record stays active', async () => {
      const store = liveFakeStore([
        row({
          state: 'mr-open',
          mr_ref: 'mr-url',
          detail: JSON.stringify({ ...repo, routeGoneSince: pastWindow() }),
        }),
      ]);
      const tickLogger = mockServices.logger.mock();
      const gitlab: any = {
        getProject: jest
          .fn()
          .mockResolvedValue({ archived: true, defaultBranch: 'main' }),
        closeMergeRequest: jest.fn().mockResolvedValue(undefined),
        findOpenMergeRequest: jest.fn().mockResolvedValue(undefined),
        deleteBranch: jest.fn().mockResolvedValue(undefined),
      };
      const kong: any = {
        getRouteAssociatedPlugins: jest.fn().mockRejectedValue(routeGone()),
        checkRoutesReadable: jest
          .fn()
          .mockRejectedValue(
            new KongApiError('Kong API request failed: 404 Not Found', 404),
          ),
        removeRoutePlugin: jest.fn(),
      };

      await reconcilePromotions({
        logger: tickLogger,
        gitlab,
        kong,
        store,
        config,
      });

      expect(kong.checkRoutesReadable).toHaveBeenCalledWith('default');
      expect(kong.removeRoutePlugin).not.toHaveBeenCalled();
      expect(gitlab.closeMergeRequest).not.toHaveBeenCalled();
      expect(gitlab.deleteBranch).not.toHaveBeenCalled();
      expect(store.rows[0].state).toBe('mr-open');
      expect(tickLogger.warn).toHaveBeenCalledTimes(1);
      expect(tickLogger.warn).toHaveBeenCalledWith(
        expect.stringContaining('did not list its routes'),
        expect.objectContaining({ promotionId: 1 }),
      );
    });
  });
});
