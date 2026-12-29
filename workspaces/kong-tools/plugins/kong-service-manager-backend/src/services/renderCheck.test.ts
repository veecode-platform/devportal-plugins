import * as fs from 'fs/promises';
import * as path from 'path';
import { renderCheck } from './renderCheck';
import { rateLimitingAdapter } from './adapters/rateLimiting';
import { correlationIdAdapter } from './adapters/correlationId';
import { copyGoldenPathRepo } from './__fixtures__/copyGoldenPathRepo';

describe('renderCheck', () => {
  let repoDir: string;

  beforeEach(async () => {
    repoDir = await copyGoldenPathRepo();
  });

  afterEach(async () => {
    await fs.rm(repoDir, { recursive: true, force: true });
  });

  it('rate-limiting: creates the KongPlugin manifest and confirms it equals the live config', async () => {
    const templatePath = path.join(repoDir, 'chart/templates/kongplugin-rate-limiting.yaml');
    await expect(fs.access(templatePath)).rejects.toThrow();

    const liveConfig = { minute: 60 };
    const result = await renderCheck({
      repoDir,
      adapter: rateLimitingAdapter,
      edits: rateLimitingAdapter.toChartEdits(liveConfig),
      liveConfig,
    });

    expect(result).toEqual({ equal: true });
    await expect(fs.access(templatePath)).resolves.toBeUndefined();
  });

  it('rate-limiting: update case — a second promotion reflects the new value, not the old one', async () => {
    await renderCheck({
      repoDir,
      adapter: rateLimitingAdapter,
      edits: rateLimitingAdapter.toChartEdits({ minute: 60 }),
      liveConfig: { minute: 60 },
    });

    const updatedLiveConfig = { minute: 120 };
    const result = await renderCheck({
      repoDir,
      adapter: rateLimitingAdapter,
      edits: rateLimitingAdapter.toChartEdits(updatedLiveConfig),
      liveConfig: updatedLiveConfig,
    });

    expect(result).toEqual({ equal: true });

    // the OLD config must not still pass — this is exactly the update-case
    // guard the finalizer relies on (design 02 acceptance item 2).
    const staleCheck = await renderCheck({
      repoDir,
      adapter: rateLimitingAdapter,
      edits: [],
      liveConfig: { minute: 60 },
    });
    expect(staleCheck.equal).toBe(false);
  });

  it('correlation-id: creates the KongPlugin manifest and confirms it equals the live config', async () => {
    const liveConfig = { header_name: 'X-Correlation-Id', generator: 'uuid', echo_downstream: true };
    const result = await renderCheck({
      repoDir,
      adapter: correlationIdAdapter,
      edits: correlationIdAdapter.toChartEdits(liveConfig),
      liveConfig,
    });

    expect(result).toEqual({ equal: true });
  });

  it('correlation-id: update case — a second promotion reflects the new header, not the old one', async () => {
    await renderCheck({
      repoDir,
      adapter: correlationIdAdapter,
      edits: correlationIdAdapter.toChartEdits({ header_name: 'X-Correlation-Id', generator: 'uuid', echo_downstream: true }),
      liveConfig: { header_name: 'X-Correlation-Id', generator: 'uuid', echo_downstream: true },
    });

    const updatedLiveConfig = { header_name: 'X-Request-Trace', generator: 'uuid#counter', echo_downstream: false };
    const result = await renderCheck({
      repoDir,
      adapter: correlationIdAdapter,
      edits: correlationIdAdapter.toChartEdits(updatedLiveConfig),
      liveConfig: updatedLiveConfig,
    });

    expect(result).toEqual({ equal: true });
  });

  it('aborts with a diff when the rendered config drifts from the live config', async () => {
    const generatedFrom = { minute: 60 };
    const result = await renderCheck({
      repoDir,
      adapter: rateLimitingAdapter,
      edits: rateLimitingAdapter.toChartEdits(generatedFrom),
      // simulates the live config having changed after generation but before the check
      liveConfig: { minute: 999 },
    });

    expect(result.equal).toBe(false);
    expect(result.diff).toContain('60');
    expect(result.diff).toContain('999');
  });

  it('aborts with a diff when the chart renders no KongPlugin for the plugin type at all', async () => {
    const result = await renderCheck({
      repoDir,
      adapter: rateLimitingAdapter,
      edits: [],
      liveConfig: { minute: 60 },
    });

    expect(result.equal).toBe(false);
    expect(result.diff).toContain('rate-limiting');
  });

  describe('requireAttachment (PDR-030)', () => {
    const liveConfig = { minute: 60 };
    const check = (requireAttachment?: boolean) =>
      renderCheck({
        repoDir,
        adapter: rateLimitingAdapter,
        edits: rateLimitingAdapter.toChartEdits(liveConfig),
        liveConfig,
        requireAttachment,
      });
    /** Replaces the fixture's Ingress, which attaches the plugin, with the given resource. */
    const replaceIngress = (manifest: string) =>
      fs.writeFile(path.join(repoDir, 'chart/templates/ingress.yaml'), manifest, 'utf8');
    const ingress = (annotation: string) => `apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: {{ .Release.Name }}
  annotations:
    ${annotation}
`;
    const httpRoute = (pluginName: string) => `apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: {{ .Release.Name }}
spec:
  rules:
    - backendRefs:
        - name: {{ .Release.Name }}
    - filters:
        - type: ExtensionRef
          extensionRef:
            group: configuration.konghq.com
            kind: KongPlugin
            name: ${pluginName}
`;

    it('accepts a chart whose Ingress attaches the generated plugin', async () => {
      expect(await check(true)).toEqual({ equal: true });
    });

    it.each([
      ['an Ingress annotation built from another name', ingress('konghq.com/plugins: my-cors, my-service-rate-limiting')],
      ['an HTTPRoute filter with the generated name', httpRoute('{{ .Release.Name }}-rate-limiting')],
      ['an HTTPRoute filter built from another name', httpRoute('my-service-rate-limiting')],
    ])('accepts %s', async (_case, manifest) => {
      await replaceIngress(manifest);
      expect(await check(true)).toEqual({ equal: true });
    });

    it.each([
      ['no annotation', ingress('example.org/team: one')],
      ['an annotation for other plugins only', ingress('konghq.com/plugins: my-service-correlation-id')],
      ['an HTTPRoute filter for another plugin', httpRoute('my-service-correlation-id')],
    ])('refuses a chart with %s, and names the attachment and the setting', async (_case, manifest) => {
      await replaceIngress(manifest);
      const result = await check(true);
      expect(result.equal).toBe(false);
      expect(result.diff).toContain('konghq.com/plugins');
      expect(result.diff).toContain('-rate-limiting');
      expect(result.diff).toContain('kong.promotion.requireAttachment');
    });

    it('does not look for an attachment unless asked to', async () => {
      await replaceIngress(ingress('example.org/team: one'));
      expect(await check()).toEqual({ equal: true });
    });
  });

  // --- delete-in-code (issue #3): expectAbsent inverts the contract ---

  it('expectAbsent: succeeds once the generated template is removed', async () => {
    // Present first (a normal promote), then remove it.
    await renderCheck({
      repoDir,
      adapter: rateLimitingAdapter,
      edits: rateLimitingAdapter.toChartEdits({ minute: 60 }),
      liveConfig: { minute: 60 },
    });
    const templatePath = path.join(repoDir, 'chart/templates/kongplugin-rate-limiting.yaml');
    await expect(fs.access(templatePath)).resolves.toBeUndefined();

    const result = await renderCheck({
      repoDir,
      adapter: rateLimitingAdapter,
      edits: rateLimitingAdapter.toChartRemoval(),
      liveConfig: {},
      expectAbsent: true,
    });

    expect(result).toEqual({ equal: true });
    await expect(fs.access(templatePath)).rejects.toThrow();
    const values = await fs.readFile(path.join(repoDir, 'chart/values.yaml'), 'utf8');
    expect(values).not.toMatch(/^\s+rateLimiting:/m);
  });

  it('expectAbsent: fails while the plugin still renders (removal incomplete)', async () => {
    await renderCheck({
      repoDir,
      adapter: rateLimitingAdapter,
      edits: rateLimitingAdapter.toChartEdits({ minute: 60 }),
      liveConfig: { minute: 60 },
    });

    // No removal edit applied — the plugin is still declared.
    const result = await renderCheck({
      repoDir,
      adapter: rateLimitingAdapter,
      edits: [],
      liveConfig: {},
      expectAbsent: true,
    });

    expect(result.equal).toBe(false);
    expect(result.diff).toContain('still declares');
  });

  it('expectAbsent: rejects a deleted template that leaves its generated Ingress attachment behind', async () => {
    await renderCheck({
      repoDir,
      adapter: rateLimitingAdapter,
      edits: rateLimitingAdapter.toChartEdits({ minute: 60 }),
      liveConfig: { minute: 60 },
    });

    const result = await renderCheck({
      repoDir,
      adapter: rateLimitingAdapter,
      edits: [{ path: 'chart/templates/kongplugin-rate-limiting.yaml', op: 'delete' }],
      liveConfig: {},
      expectAbsent: true,
    });

    expect(result.equal).toBe(false);
    expect(result.diff).toContain('konghq.com/plugins');
  });
});
