/* eslint-disable @typescript-eslint/no-shadow -- the package had no eslint configuration before the Backstage bump; the violation is older, and is checked only now */
import { execFile } from 'child_process';
import { promisify } from 'util';
import { isDeepStrictEqual } from 'util';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import * as yaml from 'js-yaml';
import { Document, isMap, parseDocument } from 'yaml';
import { FileEdit, KongPluginAdapter, NormalizedConfig } from './adapters/types';

const execFileAsync = promisify(execFile);

/** Caps `helm template` output captured via execFile — normal chart output is KB-sized; this only guards against a runaway render. */
const HELM_MAX_BUFFER_BYTES = 10 * 1024 * 1024;

/**
 * Materializes a list of `FileEdit`s onto a repo checkout on disk (edit
 * paths are repo-relative, e.g. `chart/values.yaml` — the golden-path
 * convention of a `chart/` subdirectory at the repo root). Used both by the
 * generation-time equivalence check below and (later, P3) to build the
 * commit content for the promotion MR.
 */
export async function applyFileEdits(repoDir: string, edits: FileEdit[]): Promise<void> {
  for (const edit of edits) {
    const targetPath = path.join(repoDir, edit.path);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });

    if (edit.op === 'create') {
      await fs.writeFile(targetPath, edit.content, 'utf8');
      continue;
    }

    if (edit.op === 'delete') {
      // Idempotent removal (issue #3, delete-in-code): the file may already be
      // absent on a retry or preview. `force` makes a missing file a no-op.
      await fs.rm(targetPath, { force: true });
      continue;
    }

    if (edit.op === 'delete-key') {
      // Remove only the adapter-owned values entry. Keeping the rest of
      // values.yaml intact preserves team comments and sibling plugin config;
      // an absent values file is already equivalent to an absent key.
      let source: string;
      try {
        source = await fs.readFile(targetPath, 'utf8');
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') continue;
        throw err;
      }
      const doc = parseDocument(source);
      if (doc.errors.length > 0) {
        throw new Error(`${edit.path}: ${doc.errors.map(e => e.message).join('; ')}`);
      }
      if (isMap(doc.contents)) {
        doc.deleteIn(edit.keyPath);
        await fs.writeFile(targetPath, doc.toString(), 'utf8');
      }
      continue;
    }

    // Comment-preserving merge (#126): edit the YAML document in place with
    // the `yaml` Document API instead of a load/dump round-trip, so every
    // comment, quoting style and key order the adapter does not touch
    // survives — the golden chart documents its `kongPlugins` idiom inline,
    // and the promote MR must read as a minimal diff.
    let doc: Document.Parsed | Document;
    try {
      doc = parseDocument(await fs.readFile(targetPath, 'utf8'));
      if (doc.errors.length > 0) {
        throw new Error(`${edit.path}: ${doc.errors.map(e => e.message).join('; ')}`);
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw err;
      }
      doc = new Document({});
    }
    if (!isMap(doc.contents)) {
      // Empty file or a scalar/sequence at the root: start a fresh mapping.
      doc.contents = doc.createNode({}) as any;
    }
    applyPatch(doc, edit.values, []);
    await fs.writeFile(targetPath, doc.toString(), 'utf8');
  }
}

/**
 * Deep-merges `patch` into `doc` at `basePath`: plain objects recurse (so
 * sibling keys and their comments stay untouched), everything else replaces
 * the node at that path. An `{}` placeholder (the fixture's `kongPlugins: {}`)
 * is a map too, so keys are added inside it rather than replacing it.
 */
function applyPatch(doc: Document, patch: Record<string, unknown>, basePath: string[]): void {
  for (const [key, value] of Object.entries(patch)) {
    const path = [...basePath, key];
    const existing = doc.getIn(path, true);
    if (isPlainObject(value) && isMap(existing)) {
      applyPatch(doc, value, path);
    } else {
      doc.setIn(path, value);
    }
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The plugin names a rendered resource lists in its `konghq.com/plugins` annotation. */
function annotatedPlugins(doc: Record<string, unknown>): string[] {
  const metadata = isPlainObject(doc.metadata) ? doc.metadata : undefined;
  const annotations = metadata && isPlainObject(metadata.annotations) ? metadata.annotations : undefined;
  const raw = annotations?.['konghq.com/plugins'];
  return typeof raw === 'string' ? raw.split(',').map(value => value.trim()) : [];
}

/** The KongPlugin names an HTTPRoute references through `ExtensionRef` filters. */
function filteredPlugins(doc: Record<string, unknown>): string[] {
  if (doc.kind !== 'HTTPRoute') return [];
  const { rules } = (doc.spec ?? {}) as {
    rules?: Array<{ filters?: Array<{ extensionRef?: { kind?: string; name?: string } }> }>;
  };
  return (rules ?? [])
    .flatMap(rule => rule.filters ?? [])
    .filter(filter => filter.extensionRef?.kind === 'KongPlugin')
    .map(filter => filter.extensionRef?.name ?? '');
}

export interface EquivalenceResult {
  equal: boolean;
  /** Human-readable diff, present whenever `equal` is false. */
  diff?: string;
  /** The config matches and only the attachment is missing (PDR-030): `diff` is the whole reason. */
  unattached?: boolean;
}

/**
 * Generation-time equivalence check (design 02, promotion mechanics step 3):
 * apply `edits` to `repoDir` (the service repo checkout, chart under
 * `chart/` per the golden-path convention), render the chart with
 * `helm template`, extract the `KongPlugin` manifest for
 * `adapter.pluginType`, normalize it, and compare against `liveConfig`. A
 * mismatch — including a plugin type the rendered chart doesn't produce at
 * all — aborts with a diff instead of promoting a drifted config.
 */
export async function renderCheck(params: {
  repoDir: string;
  adapter: KongPluginAdapter;
  edits: FileEdit[];
  liveConfig: NormalizedConfig;
  releaseName?: string;
  /** `kong.promotion.helmPath` — resolved on PATH when a bare command. @default 'helm' */
  helmPath?: string;
  /** `kong.promotion.helmTimeoutSeconds`. @default 60 */
  helmTimeoutSeconds?: number;
  /**
   * Invert the contract for delete-in-code (issue #3): success is the plugin
   * type being *absent* from the rendered chart after `edits` (a template
   * removal) apply. `liveConfig` is not compared in this mode — there is no
   * config to reproduce, only an absence to confirm.
   */
  expectAbsent?: boolean;
  /**
   * Also require a rendered resource that attaches the plugin (PDR-030). The
   * attached name only has to end in the plugin type: a chart may build it from
   * a value other than the release name, which here is a placeholder.
   */
  requireAttachment?: boolean;
}): Promise<EquivalenceResult> {
  const {
    repoDir,
    adapter,
    edits,
    liveConfig,
    releaseName = 'promotion-check',
    helmPath = 'helm',
    helmTimeoutSeconds = 60,
    expectAbsent = false,
    requireAttachment = false,
  } = params;

  await applyFileEdits(repoDir, edits);
  const chartDir = path.join(repoDir, 'chart');

  // The portal runs with a read-only root filesystem — helm must never fall
  // back to writing under `$HOME` (its default for cache/config/data). A
  // per-run scratch dir keeps every `helm template` invocation isolated and
  // writable, and is discarded regardless of outcome.
  const scratchDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kong-helm-'));

  let stdout: string;
  try {
    ({ stdout } = await execFileAsync(helmPath, ['template', releaseName, chartDir], {
      timeout: helmTimeoutSeconds * 1000,
      maxBuffer: HELM_MAX_BUFFER_BYTES,
      env: {
        ...process.env,
        HELM_CACHE_HOME: scratchDir,
        HELM_CONFIG_HOME: scratchDir,
        HELM_DATA_HOME: scratchDir,
      },
    }));
  } catch (err) {
    const execErr = err as NodeJS.ErrnoException & { stderr?: string };
    if (execErr.code === 'ENOENT') {
      throw new Error(
        `helm CLI not found at "${helmPath}" — the deployment must provide the helm CLI and point kong.promotion.helmPath at it (see README, "Prerequisites")`,
      );
    }
    throw new Error(`helm template failed: ${execErr.stderr || execErr.message}`);
  } finally {
    await fs.rm(scratchDir, { recursive: true, force: true });
  }

  const documents = yaml
    .loadAll(stdout)
    .filter((doc): doc is Record<string, unknown> => isPlainObject(doc));
  const manifests = documents.filter(doc => doc.kind === 'KongPlugin' && doc.plugin === adapter.pluginType);
  const generatedPluginName = `${releaseName}-${adapter.pluginType}`;
  const attachmentReferences = documents.filter(doc => annotatedPlugins(doc).includes(generatedPluginName));

  if (expectAbsent) {
    // Delete-in-code (issue #3): the removal succeeds exactly when the type no
    // longer renders and no rendered resource still attaches that generated
    // name. Any surviving manifest or annotation means the removal was
    // incomplete — refuse rather than open an MR that leaves the plugin or a
    // dangling Kong attachment behind.
    if (manifests.length === 0 && attachmentReferences.length === 0) {
      return { equal: true };
    }
    const details = [
      manifests.length > 0
        ? `rendered chart still declares ${manifests.length} KongPlugin manifest(s) of type '${adapter.pluginType}'`
        : undefined,
      attachmentReferences.length > 0
        ? `rendered chart still attaches '${generatedPluginName}' through konghq.com/plugins`
        : undefined,
    ].filter((detail): detail is string => !!detail);
    return {
      equal: false,
      diff: `${details.join('; ')} after removing the generated template — the chart references this plugin elsewhere; remove it directly in the repository`,
    };
  }

  if (manifests.length === 0) {
    return {
      equal: false,
      diff: `rendered chart has no KongPlugin manifest for plugin type '${adapter.pluginType}'`,
    };
  }
  if (manifests.length > 1) {
    // The chart declares the plugin type more than once (e.g. per-route
    // manifests reading the same value). `fromRendered` on the first one
    // can't tell which resource an edit would change, and committing the
    // shared value would silently change the others too — refuse rather
    // than pick one by render order.
    return {
      equal: false,
      diff: `rendered chart declares ${manifests.length} KongPlugin manifests of type '${adapter.pluginType}'; cannot determine which one an edit would change — edit the chart in the repository`,
    };
  }
  const manifest = manifests[0];

  const rendered = adapter.fromRendered(manifest);
  if (isDeepStrictEqual(rendered, liveConfig)) {
    const attached =
      !requireAttachment ||
      documents
        .flatMap(doc => [...annotatedPlugins(doc), ...filteredPlugins(doc)])
        .some(name => name.endsWith(`-${adapter.pluginType}`));
    if (!attached) {
      return {
        equal: false,
        unattached: true,
        diff:
          `No resource in the rendered chart attaches the KongPlugin. Add '<release name>-${adapter.pluginType}' to the ` +
          `konghq.com/plugins annotation of the route's Ingress or HTTPRoute, or to an ExtensionRef filter of the ` +
          `HTTPRoute. If the attachment is outside the chart, or depends on values that only the deploy provides, ` +
          `set kong.promotion.requireAttachment to false`,
      };
    }
    return { equal: true };
  }

  return {
    equal: false,
    diff: [
      'live config (expected):',
      JSON.stringify(liveConfig, null, 2),
      'rendered config (actual):',
      JSON.stringify(rendered, null, 2),
    ].join('\n'),
  };
}
