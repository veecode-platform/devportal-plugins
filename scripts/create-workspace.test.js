const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const repoRoot = path.resolve(__dirname, '..');
const generator = path.join(repoRoot, 'scripts', 'create-workspace.js');
const generatorModule = require(generator);

function runGenerator(name, role) {
  const outputRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'devportal-workspace-'));
  execFileSync(process.execPath, [generator, name, '--role', role, '--output-root', outputRoot, '--shell-only'], {
    cwd: repoRoot,
    stdio: 'pipe',
    encoding: 'utf8',
  });
  return path.join(outputRoot, name);
}

function allTextFiles(root) {
  const files = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const filePath = path.join(root, entry.name);
    if (entry.isDirectory()) {
      files.push(...allTextFiles(filePath));
    } else if (!entry.isSymbolicLink()) {
      files.push(filePath);
    }
  }
  return files;
}

function assertNoTemplateTokens(root) {
  for (const filePath of allTextFiles(root)) {
    const content = fs.readFileSync(filePath);
    if (content.includes(0)) continue;
    const text = content.toString('utf8');
    assert.doesNotMatch(text, /\{\{[^}]+\}\}/, filePath);
    assert.doesNotMatch(text, /dummy/i, filePath);
  }
}

function workspaceSnapshot(root) {
  return allTextFiles(root)
    .map(filePath => [
      path.relative(root, filePath),
      fs.readFileSync(filePath),
    ])
    .sort(([left], [right]) => left.localeCompare(right));
}

test('creates a frontend-plugin workspace shell with an app harness', () => {
  const workspace = runGenerator('hello', 'frontend-plugin');
  const rootPackage = JSON.parse(fs.readFileSync(path.join(workspace, 'package.json')));

  assert.equal(rootPackage.name, 'hello');
  assert.ok(!fs.existsSync(path.join(workspace, 'plugins')));
  assert.equal(fs.readFileSync(path.join(workspace, 'yarn.lock'), 'utf8'), '');
  assert.ok(fs.existsSync(path.join(workspace, 'packages', 'app')));
  assert.ok(fs.existsSync(path.join(workspace, 'playwright.config.ts')));
  assert.ok(fs.existsSync(path.join(workspace, 'e2e-tests', 'app.test.ts')));
  assert.ok(fs.existsSync(path.join(workspace, '.changeset', 'config.json')));
  assert.ok(fs.existsSync(path.join(workspace, 'dynamic-plugins.yaml')));
  assert.ok(fs.existsSync(path.join(workspace, 'AGENTS.md')));
  const agents = fs.readFileSync(path.join(workspace, 'AGENTS.md'), 'utf8');
  assert.match(agents, /harness is `packages\/app plus Playwright`/);
  assert.match(agents, /PLAYWRIGHT_URL/);
  assert.doesNotMatch(agents, /source for generated/);
  assert.doesNotMatch(agents, /``/);
  const dynamicConfig = fs.readFileSync(
    path.join(workspace, 'dynamic-plugins.yaml'),
    'utf8',
  );
  assert.match(
    dynamicConfig,
    /package: \.\/dynamic-plugins-src\/veecode-platform-backstage-plugin-hello\n/,
  );
  assert.doesNotMatch(dynamicConfig, /\.\/dynamic-plugins\/dist\//);
  assert.doesNotMatch(
    dynamicConfig,
    /pluginConfig|dynamicRoutes|importName/,
    'the new frontend system mounts the page from the plugin, not from wiring',
  );
  const playwrightConfig = fs.readFileSync(
    path.join(workspace, 'playwright.config.ts'),
    'utf8',
  );
  assert.match(playwrightConfig, /PLAYWRIGHT_URL/);
  assert.doesNotMatch(playwrightConfig, /PLAYWRIGHT_TARGET/);
  const app = fs.readFileSync(
    path.join(workspace, 'packages', 'app', 'src', 'App.tsx'),
    'utf8',
  );
  assert.doesNotMatch(app, /backstage-plugin-hello/);
  assert.match(app, /from '@backstage\/frontend-defaults'/);
  assertNoTemplateTokens(workspace);
});

test('creates a backend-plugin workspace shell with a backend harness', () => {
  const workspace = runGenerator('hello', 'backend-plugin');
  const rootPackage = JSON.parse(fs.readFileSync(path.join(workspace, 'package.json')));

  assert.equal(rootPackage.name, 'hello');
  assert.ok(fs.existsSync(path.join(workspace, 'packages', 'backend')));
  assert.ok(!fs.existsSync(path.join(workspace, 'plugins')));
  const backendIndex = fs.readFileSync(
    path.join(workspace, 'packages', 'backend', 'src', 'index.ts'),
    'utf8',
  );
  assert.doesNotMatch(backendIndex, /backstage-plugin-hello/);
  assert.ok(!fs.existsSync(path.join(workspace, 'packages', 'app')));
  assert.ok(fs.existsSync(path.join(workspace, 'dynamic-plugins.yaml')));
  const dynamicConfig = fs.readFileSync(
    path.join(workspace, 'dynamic-plugins.yaml'),
    'utf8',
  );
  assert.match(
    dynamicConfig,
    /package: \.\/dynamic-plugins-src\/veecode-platform-backstage-plugin-hello-backend-dynamic\n/,
  );
  assert.doesNotMatch(dynamicConfig, /\.\/dynamic-plugins\/dist\//);
  assert.ok(fs.existsSync(path.join(workspace, 'AGENTS.md')));
  const agents = fs.readFileSync(path.join(workspace, 'AGENTS.md'), 'utf8');
  assert.match(agents, /harness is `packages\/backend plus backend unit tests`/);
  assert.match(agents, /\/api\/hello\/health/);
  assert.doesNotMatch(agents, /Playwright/);
  assert.doesNotMatch(agents, /source for generated/);
  assert.doesNotMatch(agents, /``/);
  assertNoTemplateTokens(workspace);
});

const LEGACY_FRONTEND =
  /app-defaults|core-app-api|FlatRoutes|createPlugin\b|createRoutableExtension|scalprum|dynamicRoutes|mountPoints/;

test('a frontend-plugin workspace shell has nothing of the legacy frontend system', () => {
  const workspace = runGenerator('hello', 'frontend-plugin');

  for (const filePath of allTextFiles(workspace)) {
    assert.doesNotMatch(
      fs.readFileSync(filePath, 'utf8'),
      LEGACY_FRONTEND,
      path.relative(workspace, filePath),
    );
  }
});

test('the frontend dev shell opens on the plugin page without a backend to sign in to', () => {
  const workspace = runGenerator('hello-world', 'frontend-plugin');
  const config = fs.readFileSync(path.join(workspace, 'app-config.yaml'), 'utf8');

  assert.match(config, /- sign-in-page:app: false/);
  assert.match(config, /to: \/hello-world\n/);
  assert.doesNotMatch(config, /^auth:/m);
});

test('the workspace shells follow the host line and the export CLI of the 4.x', () => {
  for (const role of ['frontend-plugin', 'backend-plugin']) {
    const workspace = runGenerator('hello', role);
    const host = JSON.parse(fs.readFileSync(path.join(workspace, 'backstage.json')));
    const text = allTextFiles(workspace)
      .map(filePath => fs.readFileSync(filePath, 'utf8'))
      .join('\n');

    assert.equal(host.version, '1.54.9', role);
    assert.doesNotMatch(text, /red-hat-developer-hub\/cli/, `${role}: the product package owns the export CLI`);
    assert.match(
      fs.readFileSync(path.join(workspace, 'Makefile'), 'utf8'),
      /yarn export-dynamic/,
      role,
    );
    assert.match(
      JSON.parse(fs.readFileSync(path.join(workspace, 'package.json'))).scripts['dev:dynamic'],
      /^RHDH_CLI_VERSION=2\.1\.3 bash /,
      role,
    );
  }
});

test('rejects an unsupported role before creating a workspace', () => {
  const outputRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'devportal-workspace-'));

  assert.throws(
    () =>
      execFileSync(
        process.execPath,
        [generator, 'hello', '--role', 'common-library', '--output-root', outputRoot],
        { cwd: repoRoot, stdio: 'pipe', encoding: 'utf8' },
      ),
    /Unsupported role/,
  );
  assert.deepEqual(fs.readdirSync(outputRoot), []);
});

test('rejects flags without values before creating a workspace', () => {
  const outputRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'devportal-workspace-'));

  for (const args of [
    ['hello', '--role'],
    ['hello', '--role', '--output-root', outputRoot],
    ['hello', '--role', 'frontend-plugin', '--output-root'],
  ]) {
    assert.throws(
      () => execFileSync(process.execPath, [generator, ...args], {
        cwd: repoRoot,
        stdio: 'pipe',
        encoding: 'utf8',
      }),
      /requires a value/,
    );
  }

  assert.deepEqual(fs.readdirSync(outputRoot), []);
});

test('does not overwrite a destination that already exists', () => {
  const outputRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'devportal-workspace-'));
  const destination = path.join(outputRoot, 'hello');
  fs.mkdirSync(destination);
  const sentinel = path.join(destination, 'keep-me.txt');
  fs.writeFileSync(sentinel, 'existing workspace');

  assert.throws(
    () => generatorModule.createWorkspace({
      name: 'hello',
      role: 'frontend-plugin',
      outputRoot,
    }),
    /Workspace already exists/,
  );
  assert.equal(fs.readFileSync(sentinel, 'utf8'), 'existing workspace');
});

test('rolls back only the destination created by a failed execution', () => {
  const outputRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'devportal-workspace-'));
  const originalWriteFileSync = fs.writeFileSync;
  let failedWrite = false;
  fs.writeFileSync = (...args) => {
    if (!failedWrite && String(args[0]).startsWith(outputRoot)) {
      failedWrite = true;
      throw new Error('injected copy failure');
    }
    return originalWriteFileSync(...args);
  };

  try {
    assert.throws(
      () => generatorModule.createWorkspace({
        name: 'hello',
        role: 'frontend-plugin',
        outputRoot,
        shellOnly: true,
      }),
      /injected copy failure/,
    );
  } finally {
    fs.writeFileSync = originalWriteFileSync;
  }

  assert.deepEqual(fs.readdirSync(outputRoot), []);
});

test('generates deterministic content for the same input', () => {
  const firstRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'devportal-workspace-'));
  const secondRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'devportal-workspace-'));
  const first = generatorModule.createWorkspace({
    name: 'hello',
    role: 'frontend-plugin',
    outputRoot: firstRoot,
    shellOnly: true,
  });
  const second = generatorModule.createWorkspace({
    name: 'hello',
    role: 'frontend-plugin',
    outputRoot: secondRoot,
    shellOnly: true,
  });

  assert.deepEqual(workspaceSnapshot(first), workspaceSnapshot(second));
});

test('grafts the dynamic-export fields onto what backstage-cli new writes', () => {
  const upstream = {
    name: '@veecode-platform/backstage-plugin-hello',
    backstage: { role: 'frontend-plugin', pluginId: 'hello' },
    scripts: { build: 'backstage-cli package build' },
  };
  const grafted = generatorModule.graftProductManifest(upstream, {
    role: 'frontend-plugin',
    packageName: upstream.name,
  });

  assert.equal(grafted.private, true);
  assert.deepEqual(grafted.backstage, {
    role: 'frontend-plugin',
    pluginId: 'hello',
    pluginPackages: ['@veecode-platform/backstage-plugin-hello'],
  });
  assert.equal(grafted.scripts.build, 'backstage-cli package build');
  assert.equal(grafted.scripts['export-dynamic'], 'rhdh-cli plugin export');
  assert.equal(grafted.devDependencies['@red-hat-developer-hub/cli'], '2.1.3');
  assert.equal(grafted.scalprum, undefined);
  assert.equal(grafted.dependencies['@remixicon/react'], '^4.6.0');

  const backend = generatorModule.graftProductManifest(
    { name: '@veecode-platform/backstage-plugin-hello-backend', backstage: {}, scripts: {} },
    { role: 'backend-plugin', packageName: '@veecode-platform/backstage-plugin-hello-backend' },
  );
  assert.equal(backend.scripts['export-dynamic'], 'rhdh-cli plugin export');
  assert.equal(backend.devDependencies['@red-hat-developer-hub/cli'], '2.1.3');
  assert.equal(backend.dependencies?.['@remixicon/react'], undefined);
});

test('pins the Backstage CLI family to the host release', () => {
  const manifest = {
    packages: [
      { name: '@backstage/cli', version: '0.36.5' },
      { name: '@backstage/cli-common', version: '0.3.0' },
      { name: '@backstage/cli-defaults', version: '0.1.5' },
      { name: '@backstage/cli-module-new', version: '0.1.6' },
      { name: '@backstage/cli-node', version: '0.3.4' },
      { name: '@backstage/core-components', version: '0.18.13' },
    ],
  };

  assert.deepEqual(generatorModule.cliResolutions(manifest), {
    '@backstage/cli': '0.36.5',
    '@backstage/cli-defaults': '0.1.5',
    '@backstage/cli-module-new': '0.1.6',
    '@backstage/cli-node': '0.3.4',
  });
  assert.throws(
    () => generatorModule.cliResolutions({ packages: [] }),
    /no @backstage\/cli/,
  );
});

test('gives the generated plugin the title and icon the sidebar needs', () => {
  const pluginSource = [
    "import { rootRouteRef } from './routes';",
    '',
    'export const helloWorldPlugin = createFrontendPlugin({',
    "  pluginId: 'hello-world',",
    '  extensions: [page],',
    '});',
    '',
  ].join('\n');
  const patched = generatorModule.addNavigation(pluginSource, {
    name: 'hello-world',
    title: 'Hello World',
  });

  assert.equal(
    patched,
    [
      "import { RiPuzzleLine } from '@remixicon/react';",
      "import { rootRouteRef } from './routes';",
      '',
      'export const helloWorldPlugin = createFrontendPlugin({',
      "  pluginId: 'hello-world',",
      "  title: 'Hello World',",
      '  icon: <RiPuzzleLine />,',
      '  extensions: [page],',
      '});',
      '',
    ].join('\n'),
  );
  assert.throws(
    () => generatorModule.addNavigation('export const x = 1;\n', { name: 'x', title: 'X' }),
    /template changed shape/,
  );
});

test('installs the plugin default export in the dev shell', () => {
  const workspace = runGenerator('hello', 'frontend-plugin');
  const app = fs.readFileSync(
    path.join(workspace, 'packages', 'app', 'src', 'App.tsx'),
    'utf8',
  );
  const wired = generatorModule.addFeature(app, {
    camelName: 'hello',
    packageName: '@veecode-platform/backstage-plugin-hello',
  });

  assert.match(
    wired,
    /import helloPlugin from '@veecode-platform\/backstage-plugin-hello';/,
  );
  assert.match(wired, /features: \[helloPlugin\]/);
  assert.throws(
    () => generatorModule.addFeature('export {};\n', { camelName: 'x', packageName: 'x' }),
    /App\.tsx/,
  );
});

test('declares /health unauthenticated in the generated backend plugin', () => {
  const pluginSource = [
    "      async init({ httpAuth, httpRouter, todoList }) {",
    '        httpRouter.use(',
    '          await createRouter({',
    '            httpAuth,',
    '            todoList,',
    '          }),',
    '        );',
    '      },',
    '',
  ].join('\n');
  const patched = generatorModule.addHealthPolicy(pluginSource);

  assert.equal(
    patched,
    [
      "      async init({ httpAuth, httpRouter, todoList }) {",
      '        httpRouter.use(',
      '          await createRouter({',
      '            httpAuth,',
      '            todoList,',
      '          }),',
      '        );',
      '        httpRouter.addAuthPolicy({',
      "          path: '/health',",
      "          allow: 'unauthenticated',",
      '        });',
      '      },',
      '',
    ].join('\n'),
  );
  assert.throws(
    () => generatorModule.addHealthPolicy('export const x = 1;\n'),
    /template changed shape/,
  );
});

test('adds the health route to the generated router', () => {
  const routerSource = '  const router = Router();\n  router.use(express.json());\n';
  const patched = generatorModule.addHealthRoute(routerSource);

  assert.equal(
    patched,
    [
      '  const router = Router();',
      "  router.get('/health', (_req, res) => {",
      "    res.json({ status: 'ok' });",
      '  });',
      '  router.use(express.json());',
      '',
    ].join('\n'),
  );
  assert.throws(
    () => generatorModule.addHealthRoute('const r = 1;\n'),
    /template changed shape/,
  );
});

test('writes a health test that calls the route without credentials', () => {
  const source = generatorModule.healthTestSource({
    name: 'hello-world',
    camelName: 'helloWorld',
  });

  assert.match(source, /import \{ helloWorldPlugin \} from '\.\/plugin';/);
  assert.match(source, /get\('\/api\/hello-world\/health'\)/);
  assert.doesNotMatch(source, /Authorization|token/i);
});

test('refuses a generated frontend package that is not on the new frontend system', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'devportal-plugin-'));
  fs.mkdirSync(path.join(root, 'src'));
  fs.writeFileSync(path.join(root, 'src', 'index.ts'), "export { helloPlugin as default } from './plugin';\n");
  fs.writeFileSync(
    path.join(root, 'src', 'plugin.tsx'),
    "import { createFrontendPlugin } from '@backstage/frontend-plugin-api';\n",
  );
  assert.doesNotThrow(() => generatorModule.assertNewFrontendSystem(root));

  fs.writeFileSync(path.join(root, 'src', 'plugin.ts'), "import { createPlugin } from '@backstage/core-plugin-api';\n");
  assert.throws(() => generatorModule.assertNewFrontendSystem(root), /legacy frontend system/);

  fs.rmSync(path.join(root, 'src', 'plugin.ts'));
  fs.writeFileSync(path.join(root, 'src', 'index.ts'), "export { helloPlugin } from './plugin';\n");
  assert.throws(() => generatorModule.assertNewFrontendSystem(root), /default export/);
});
