import type {
  DynamicPluginProvider,
  FrontendDynamicPlugin,
} from '@backstage/backend-dynamic-feature-service';
import type {
  LoggerService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import { mockServices, TestDatabases } from '@backstage/backend-test-utils';
import { InMemoryCatalogClient } from '@backstage/catalog-client/testUtils';
import {
  AuthorizeResult,
  type PolicyDecision,
} from '@backstage/plugin-permission-common';
import { ServerPermissionClient } from '@backstage/plugin-permission-node';
import {
  ExtensionsCatalogClient,
  type ExtensionsApi,
  type ExtensionsPackage,
  type ExtensionsPlugin,
} from '@red-hat-developer-hub/backstage-plugin-extensions-common';
import type { JsonObject } from '@backstage/types';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { parse, stringify } from 'yaml';

import { InstallationDataService } from './installation/InstallationDataService';
import { createRouter } from './router';

const databases = TestDatabases.create({ ids: ['SQLITE_3'] });

const LOADED = 'oci://quay.io/example/loaded:1.0.0!example-loaded';
const BROKEN = 'oci://quay.io/example/broken:1.0.0!example-broken';
const DISABLED = 'oci://quay.io/example/disabled:1.0.0!example-disabled';
const INSTALLED_NOW = 'oci://quay.io/example/fresh:1.0.0!example-fresh';
const UNKNOWN = 'oci://quay.io/example/unknown:1.0.0';
const SHARED = 'oci://quay.io/example/shared:1.0.0!example-shared';
const EDITOR = 'oci://quay.io/example/editor:1.0.0!example-editor';
const TWIN = 'oci://quay.io/example/twin:1.0.0!example-twin';
const QUIET = 'oci://quay.io/example/quiet:1.0.0!example-quiet';

// A ref names its plugin only when it carries a !selector, and even then the
// loaded plugin's name is the package.json name of the extracted folder, which
// is not the selector. The catalog's Package entity is what ties the two.
const WITH_SELECTOR =
  'oci://quay.io/example/bundle:1.0.0!example-with-selector';
const WITHOUT_SELECTOR_TAG = 'oci://quay.io/example/plain-tag:1.0.0';
const WITHOUT_SELECTOR_DIGEST = `oci://quay.io/example/plain-digest@sha256:${'a'.repeat(
  64,
)}`;

function catalogPackage(
  dynamicArtifact: string,
  packageName: string,
): ExtensionsPackage {
  return {
    apiVersion: 'extensions.backstage.io/v1alpha1',
    kind: 'Package',
    metadata: { name: packageName.replace('@', '').replace('/', '-') },
    spec: { packageName, dynamicArtifact },
  };
}

function catalogPlugin(
  name: string,
  ...packages: ExtensionsPackage[]
): ExtensionsPlugin {
  return {
    apiVersion: 'extensions.backstage.io/v1alpha1',
    kind: 'Plugin',
    metadata: { name },
    relations: packages.map(pkg => ({
      type: 'hasPart',
      targetRef: `package:default/${pkg.metadata.name}`,
    })),
  };
}

const freshPackage = catalogPackage(INSTALLED_NOW, '@example/fresh');
const sonarqubeExample = [
  {
    title: 'Default',
    content: { sonarqube: { baseUrl: '${SONARQUBE_URL}' } },
  },
];
// Two packages with the example of the editor package. The default list of the
// plugin index carries the example of the first one only.
const twinPackage = catalogPackage(TWIN, '@example/twin');
twinPackage.spec!.appConfigExamples = sonarqubeExample;
const quietPackage = catalogPackage(QUIET, '@example/quiet');
quietPackage.spec!.appConfigExamples = sonarqubeExample;
quietPackage.metadata.annotations = {
  'veecode.com/example-in-default-list': 'false',
};
const catalogPackages = [
  freshPackage,
  catalogPackage(LOADED, '@example/loaded'),
  catalogPackage(BROKEN, '@example/broken'),
  catalogPackage(WITH_SELECTOR, '@example/with-selector'),
  catalogPackage(WITHOUT_SELECTOR_TAG, '@example/plain-tag'),
  catalogPackage(WITHOUT_SELECTOR_DIGEST, '@example/plain-digest'),
  catalogPackage(SHARED, '@example/shared-a'),
  catalogPackage(SHARED, '@example/shared-b'),
  twinPackage,
  quietPackage,
];

// The three shapes of a stored ref, each with the catalog entity that
// describes it and the name its plugin has once loaded.
const loadedShapes: Array<[string, string, string, string]> = [
  [
    'a ref with a !selector',
    WITH_SELECTOR,
    'example-with-selector',
    'example-with-selector-dynamic',
  ],
  [
    'a ref without a selector, by tag',
    WITHOUT_SELECTOR_TAG,
    'example-plain-tag',
    '@example/plain-tag-dynamic',
  ],
  [
    'a ref without a selector, by digest',
    WITHOUT_SELECTOR_DIGEST,
    'example-plain-digest',
    'example-plain-digest',
  ],
];

let catalogFails = false;

// One plugin made of a screen, its backend and a module.
const SPLIT_FRONT = 'oci://quay.io/example/split:1.0.0';
const SPLIT_BACKEND = 'oci://quay.io/example/split-backend:1.0.0';
const SPLIT_MODULE = 'oci://quay.io/example/split-module:1.0.0';
const splitPackages = [
  catalogPackage(SPLIT_FRONT, '@example/split'),
  catalogPackage(SPLIT_BACKEND, '@example/split-backend'),
  catalogPackage(SPLIT_MODULE, '@example/split-module'),
];

const editorPackage: ExtensionsPackage = {
  apiVersion: 'extensions.backstage.io/v1alpha1',
  kind: 'Package',
  metadata: { name: 'example-editor' },
  spec: {
    packageName: '@example/editor',
    dynamicArtifact: EDITOR,
    appConfigExamples: [
      {
        title: 'Default',
        content: { sonarqube: { baseUrl: '${SONARQUBE_URL}' } },
      },
    ],
  },
};

const extensionsApi: Pick<
  ExtensionsApi,
  | 'getPackageByName'
  | 'getPackagePlugins'
  | 'getPackages'
  | 'getPluginByName'
  | 'getPluginPackages'
  | 'getPlugins'
> = {
  getPackageByName: async (_namespace, name) => {
    const found = [...catalogPackages, editorPackage, ...splitPackages].find(
      pkg => pkg.metadata.name === name,
    );
    if (!found) {
      throw new Error(`no package ${name} in the test catalog`);
    }
    return found;
  },
  getPackagePlugins: async () => [],
  getPluginByName: async (namespace, name) => {
    if (
      !['example-editor', 'example-fresh-plugin', 'example-split'].includes(
        name,
      )
    ) {
      throw new Error(`no plugin ${name} in the test catalog`);
    }
    const plugin: ExtensionsPlugin = {
      apiVersion: 'extensions.backstage.io/v1alpha1',
      kind: 'Plugin',
      metadata: { name, namespace },
    };
    return plugin;
  },
  getPluginPackages: async (_namespace, name) =>
    ({
      'example-editor': [editorPackage],
      'example-fresh-plugin': [freshPackage],
      'example-split': splitPackages,
    }[name] ?? []),
  getPackages: async request => {
    if (catalogFails) {
      throw new Error('catalog unavailable');
    }
    const filter = request.filter as
      | Record<string, string | string[]>
      | undefined;
    if (filter?.['spec.packageName']) {
      const named = [...catalogPackages, ...splitPackages].filter(
        pkg => pkg.spec?.packageName === filter['spec.packageName'],
      );
      return { items: named, totalItems: named.length, pageInfo: {} };
    }
    const wanted = filter && [filter['spec.dynamicArtifact']].flat();
    const items = catalogPackages.filter(
      pkg => !wanted || wanted.includes(pkg.spec?.dynamicArtifact as string),
    );
    return { items, totalItems: items.length, pageInfo: {} };
  },
  getPlugins: async () => {
    const items = [catalogPlugin('team-a', freshPackage), catalogPlugin('b')];
    return { items, totalItems: items.length, pageInfo: {} };
  },
};

function loadedPlugins(names: string[]): DynamicPluginProvider {
  const plugins: FrontendDynamicPlugin[] = names.map(name => ({
    name,
    version: '1.0.0',
    role: 'frontend-plugin',
    platform: 'web',
  }));
  return {
    plugins: () => plugins,
    frontendPlugins: () => plugins,
    backendPlugins: () => [],
    getScannedPackage: () => {
      throw new Error('getScannedPackage is not used by the router');
    },
  };
}

const temporaryFolders: string[] = [];

// The configuration of a portal that writes the installation file.
function withInstallationFile(): JsonObject {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'marketplace-router-'));
  temporaryFolders.push(folder);
  const file = path.join(folder, 'extensions-install.yaml');
  return { extensions: { installation: { saveToSingleFile: { file } } } };
}

afterAll(() => {
  temporaryFolders.forEach(folder =>
    fs.rmSync(folder, { recursive: true, force: true }),
  );
});

async function bootPortal(options: {
  loaded: string[];
  storedBeforeBoot: Array<{ package: string; disabled: boolean }>;
  configsBeforeBoot?: Record<string, string>;
  config?: JsonObject;
  permissions?: PermissionsService;
  logger?: LoggerService;
}): Promise<express.Express> {
  const config = mockServices.rootConfig({
    data: options.config ?? withInstallationFile(),
  });
  const installationDataService = await InstallationDataService.create({
    config,
    extensionsApi: extensionsApi as ExtensionsApi,
    logger: mockServices.logger.mock(),
    database: mockServices.database({
      knex: await databases.init('SQLITE_3'),
    }),
  });
  for (const row of options.storedBeforeBoot) {
    await installationDataService.setPackageDisabled(row.package, row.disabled);
  }
  for (const [ref, yaml] of Object.entries(options.configsBeforeBoot ?? {})) {
    await installationDataService.updatePackageConfig(ref, yaml);
  }

  const router = await createRouter({
    httpAuth: mockServices.httpAuth(),
    extensionsApi: extensionsApi as ExtensionsApi,
    permissions: options.permissions ?? mockServices.permissions(),
    installationDataService,
    pluginProvider: loadedPlugins(options.loaded),
    logger: options.logger ?? mockServices.logger.mock(),
    config,
  });
  return express().use(router);
}

describe('GET /pending-changes', () => {
  beforeEach(() => {
    catalogFails = false;
  });

  it('lists an enabled package that did not load under failedInstalls', async () => {
    const app = await bootPortal({
      loaded: ['example-loaded'],
      storedBeforeBoot: [
        { package: LOADED, disabled: false },
        { package: BROKEN, disabled: false },
      ],
    });

    const response = await request(app).get('/pending-changes');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      count: 0,
      pendingInstalls: [],
      pendingRemovals: [],
      failedInstalls: [BROKEN],
    });
  });

  it('keeps a package installed in this session under pendingInstalls', async () => {
    const app = await bootPortal({ loaded: [], storedBeforeBoot: [] });

    await request(app)
      .patch('/package/default/example-fresh/configuration/disable')
      .send({ disabled: false })
      .expect(200);
    const response = await request(app).get('/pending-changes');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      count: 1,
      pendingInstalls: [INSTALLED_NOW],
      pendingRemovals: [],
      failedInstalls: [],
    });
  });

  it('never lists a disabled package under failedInstalls', async () => {
    const app = await bootPortal({
      loaded: [],
      storedBeforeBoot: [
        { package: BROKEN, disabled: false },
        { package: DISABLED, disabled: true },
      ],
    });

    const response = await request(app).get('/pending-changes');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      count: 0,
      pendingInstalls: [],
      pendingRemovals: [],
      failedInstalls: [BROKEN],
    });
  });

  it.each(loadedShapes)(
    'never lists %s whose plugin loaded under failedInstalls',
    async (_shape, ref, _entity, loadedName) => {
      const app = await bootPortal({
        loaded: [loadedName],
        storedBeforeBoot: [
          { package: ref, disabled: false },
          { package: BROKEN, disabled: false },
        ],
      });

      const response = await request(app).get('/pending-changes');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        count: 0,
        pendingInstalls: [],
        pendingRemovals: [],
        failedInstalls: [BROKEN],
      });
    },
  );

  it.each(loadedShapes)(
    'lists %s under pendingRemovals when it is disabled in this session while its plugin is loaded',
    async (_shape, ref, entityName, loadedName) => {
      const app = await bootPortal({
        loaded: [loadedName],
        storedBeforeBoot: [{ package: ref, disabled: false }],
      });

      await request(app)
        .patch(`/package/default/${entityName}/configuration/disable`)
        .send({ disabled: true })
        .expect(200);
      const response = await request(app).get('/pending-changes');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        count: 1,
        pendingInstalls: [],
        pendingRemovals: [ref],
        failedInstalls: [],
      });
    },
  );

  it.each(loadedShapes)(
    'does not list %s under pendingInstalls when it is enabled in this session while its plugin is loaded',
    async (_shape, ref, entityName, loadedName) => {
      const app = await bootPortal({
        loaded: [loadedName],
        storedBeforeBoot: [{ package: ref, disabled: false }],
      });

      await request(app)
        .patch(`/package/default/${entityName}/configuration/disable`)
        .send({ disabled: false })
        .expect(200);
      const response = await request(app).get('/pending-changes');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        count: 0,
        pendingInstalls: [],
        pendingRemovals: [],
        failedInstalls: [],
      });
    },
  );

  it('lists a ref without a selector under pendingInstalls when it is enabled in this session and not loaded', async () => {
    const app = await bootPortal({ loaded: [], storedBeforeBoot: [] });

    await request(app)
      .patch('/package/default/example-plain-tag/configuration/disable')
      .send({ disabled: false })
      .expect(200);
    const response = await request(app).get('/pending-changes');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      count: 1,
      pendingInstalls: [WITHOUT_SELECTOR_TAG],
      pendingRemovals: [],
      failedInstalls: [],
    });
  });

  it('falls back to the name in the ref for pendingRemovals when the catalog does not answer', async () => {
    const app = await bootPortal({
      loaded: ['example-loaded'],
      storedBeforeBoot: [{ package: LOADED, disabled: false }],
    });
    catalogFails = true;

    await request(app)
      .patch('/package/default/example-loaded/configuration/disable')
      .send({ disabled: true })
      .expect(200);
    const response = await request(app).get('/pending-changes');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      count: 1,
      pendingInstalls: [],
      pendingRemovals: [LOADED],
      failedInstalls: [],
    });
  });

  it('never lists a ref shared by two catalog entities when one of their plugins loaded', async () => {
    const app = await bootPortal({
      loaded: ['example-shared-a-dynamic'],
      storedBeforeBoot: [{ package: SHARED, disabled: false }],
    });

    const response = await request(app).get('/pending-changes');

    expect(response.status).toBe(200);
    expect(response.body.failedInstalls).toEqual([]);
  });

  it('does not list a package it cannot tie to a catalog entity', async () => {
    const app = await bootPortal({
      loaded: [],
      storedBeforeBoot: [{ package: UNKNOWN, disabled: false }],
    });

    const response = await request(app).get('/pending-changes');

    expect(response.status).toBe(200);
    expect(response.body.failedInstalls).toEqual([]);
  });

  it('still answers, with no failedInstalls, when the catalog lookup fails', async () => {
    catalogFails = true;
    const app = await bootPortal({
      loaded: [],
      storedBeforeBoot: [{ package: BROKEN, disabled: false }],
    });

    const response = await request(app).get('/pending-changes');

    expect(response.status).toBe(200);
    expect(response.body.failedInstalls).toEqual([]);
  });
});

describe('POST /plugin/:namespace/:name/configuration', () => {
  it('persists the pluginConfig typed in the install editor, not the appConfigExamples default', async () => {
    const app = await bootPortal({ loaded: [], storedBeforeBoot: [] });

    await request(app)
      .post('/plugin/default/example-editor/configuration')
      .send({
        configYaml: [
          `- package: ${EDITOR}`,
          '  disabled: false',
          '  pluginConfig:',
          '    sonarqube:',
          '      baseUrl: https://sonar.example.com',
          '',
        ].join('\n'),
      })
      .expect(200);

    const stored = await request(app)
      .get('/plugin/default/example-editor/configuration')
      .expect(200);

    expect(stored.body.configYaml).toContain(
      'baseUrl: https://sonar.example.com',
    );
  });

  it('applies the first appConfigExamples entry when the editor sends no pluginConfig', async () => {
    const app = await bootPortal({ loaded: [], storedBeforeBoot: [] });

    await request(app)
      .post('/plugin/default/example-editor/configuration')
      .send({
        configYaml: [`- package: ${EDITOR}`, '  disabled: false', ''].join(
          '\n',
        ),
      })
      .expect(200);

    const stored = await request(app)
      .get('/plugin/default/example-editor/configuration')
      .expect(200);

    expect(stored.body.configYaml).toContain('baseUrl: ${SONARQUBE_URL}');
  });

  it.each([
    [
      'a key indented one column off',
      [
        `- package: ${EDITOR}`,
        '  pluginConfig:',
        '    sonarqube:',
        '      baseUrl: https://sonar.example.com',
        '     apiKey: ${SONARQUBE_TOKEN}',
      ],
      5,
    ],
    [
      'an unclosed quote',
      [
        `- package: ${EDITOR}`,
        '  pluginConfig:',
        '    sonarqube:',
        '      baseUrl: "https://sonar.example.com',
        '      apiKey: ${SONARQUBE_TOKEN}',
      ],
      4,
    ],
    [
      'a tab used as indentation',
      [`- package: ${EDITOR}`, '  pluginConfig:', '\t\tsonarqube: {}'],
      3,
    ],
    [
      'a duplicate key',
      [
        `- package: ${EDITOR}`,
        '  pluginConfig:',
        '    sonarqube:',
        '      baseUrl: https://a.example.com',
        '      baseUrl: https://b.example.com',
      ],
      5,
    ],
  ])(
    'answers 400 naming the line of %s and stores nothing',
    async (_name, lines, line) => {
      const app = await bootPortal({ loaded: [], storedBeforeBoot: [] });

      const response = await request(app)
        .post('/plugin/default/example-editor/configuration')
        .send({ configYaml: lines.join('\n') });

      expect(response.status).toBe(400);
      expect(response.body.error.message).toMatch(
        new RegExp(`^Invalid YAML at line ${line}, column \\d+: `),
      );
      const stored = await request(app)
        .get('/plugin/default/example-editor/configuration')
        .expect(200);
      expect(stored.body.configYaml ?? '').not.toContain('sonarqube');
    },
  );
});

describe('a plugin with only part of its packages recorded', () => {
  const url = '/plugin/default/example-split/configuration';
  const entry = (ref: string, disabled = false) =>
    `- package: ${ref}\n  disabled: ${disabled}\n`;

  it('names the packages that have no record when the configuration is read', async () => {
    const app = await bootPortal({
      loaded: [],
      storedBeforeBoot: [{ package: SPLIT_FRONT, disabled: false }],
    });

    const answer = await request(app).get(url).expect(200);

    expect(answer.body.configYaml).toContain(SPLIT_FRONT);
    expect(answer.body.missingPackages).toEqual([SPLIT_BACKEND, SPLIT_MODULE]);
  });

  it('names the packages that the stored change leaves out', async () => {
    const app = await bootPortal({ loaded: [], storedBeforeBoot: [] });

    const answer = await request(app)
      .post(url)
      .send({ configYaml: entry(SPLIT_FRONT) })
      .expect(200);

    expect(answer.body).toEqual({
      status: 'OK',
      warnings: {
        missingPackages: ['@example/split-backend', '@example/split-module'],
      },
    });
  });

  it('names none when every package is recorded, a disabled one and an older version included, or already runs', async () => {
    const app = await bootPortal({
      loaded: ['example-split-module-dynamic'],
      storedBeforeBoot: [
        { package: SPLIT_BACKEND.replace('1.0.0', '0.9.0'), disabled: true },
      ],
    });

    const answer = await request(app)
      .post(url)
      .send({ configYaml: entry(SPLIT_FRONT) })
      .expect(200);

    expect(answer.body).toEqual({ status: 'OK' });
    const read = await request(app).get(url).expect(200);
    expect(read.body.missingPackages).toEqual([]);
  });
});

describe('the example of a package whose keys are already set', () => {
  const url = '/package/default/example-editor/configuration';
  const other = (baseUrl: string) => ({
    [LOADED]: `package: ${LOADED}\npluginConfig:\n  sonarqube:\n    baseUrl: ${baseUrl}\n`,
  });
  const requests: Array<[string, (app: express.Express) => request.Test]> = [
    [
      'POST',
      app =>
        request(app)
          .post(url)
          .send({ configYaml: `package: ${EDITOR}\ndisabled: false` }),
    ],
    [
      'PATCH',
      app => request(app).patch(`${url}/disable`).send({ disabled: false }),
    ],
  ];

  it.each(requests)(
    'is left out by %s when another enabled package sets them to another value',
    async (_method, send) => {
      const app = await bootPortal({
        loaded: [],
        storedBeforeBoot: [],
        configsBeforeBoot: other('https://typed.example.com'),
      });

      await send(app).expect(200);

      const stored = await request(app).get(url).expect(200);
      expect(stored.body.configYaml).toContain(EDITOR);
      expect(stored.body.configYaml).not.toContain('sonarqube');
    },
  );

  it('is left out when the running portal sets them', async () => {
    const app = await bootPortal({
      loaded: [],
      storedBeforeBoot: [],
      config: {
        ...withInstallationFile(),
        sonarqube: { baseUrl: 'https://deployed.example.com' },
      },
    });

    await requests[0][1](app).expect(200);

    const stored = await request(app).get(url).expect(200);
    expect(stored.body.configYaml).not.toContain('sonarqube');
  });

  it('is stored when the other package sets the same value', async () => {
    const app = await bootPortal({
      loaded: [],
      storedBeforeBoot: [],
      configsBeforeBoot: other('${SONARQUBE_URL}'),
    });

    await requests[0][1](app).expect(200);

    const stored = await request(app).get(url).expect(200);
    expect(stored.body.configYaml).toContain('baseUrl: ${SONARQUBE_URL}');
  });
});

describe('a key that two enabled packages set to different values', () => {
  const url = '/package/default/example-editor/configuration';
  const row = (ref: string, baseUrl: string, disabled = false) => ({
    [ref]: `package: ${ref}\ndisabled: ${disabled}\npluginConfig:\n  sonarqube:\n    baseUrl: ${baseUrl}\n`,
  });
  const save = (app: express.Express, baseUrl: string) =>
    request(app)
      .post(url)
      .send({ configYaml: row(EDITOR, baseUrl)[EDITOR] })
      .expect(200);
  const conflictWith = (packageName: string) => [
    { key: 'sonarqube.baseUrl', packageName },
  ];

  beforeEach(() => {
    catalogFails = false;
    process.env.SONARQUBE_URL = 'https://sonarqube.example.com';
  });
  afterEach(() => {
    delete process.env.SONARQUBE_URL;
  });

  it('is stored, and the answer names the key and the other package', async () => {
    const app = await bootPortal({
      loaded: [],
      storedBeforeBoot: [],
      configsBeforeBoot: row(TWIN, 'https://one.example.com'),
    });

    const answer = await save(app, 'https://two.example.com');

    expect(answer.body).toEqual({
      status: 'OK',
      warnings: { conflictingConfigKeys: conflictWith('@example/twin') },
    });
    const stored = await request(app).get(url).expect(200);
    expect(stored.body.configYaml).toContain('https://two.example.com');
  });

  it('is found when the record of the other package has no configuration, because the default list gives it the example', async () => {
    const app = await bootPortal({
      loaded: [],
      storedBeforeBoot: [
        { package: TWIN, disabled: false },
        { package: QUIET, disabled: false },
      ],
    });

    const answer = await save(app, 'https://two.example.com');

    expect(answer.body.warnings).toEqual({
      conflictingConfigKeys: conflictWith('@example/twin'),
    });
  });

  it('is found when the package is enabled after the other one was edited', async () => {
    const app = await bootPortal({
      loaded: [],
      storedBeforeBoot: [],
      configsBeforeBoot: row(EDITOR, 'https://two.example.com'),
    });

    const answer = await request(app)
      .patch('/package/default/example-twin/configuration/disable')
      .send({ disabled: false })
      .expect(200);

    expect(answer.body.warnings).toEqual({
      conflictingConfigKeys: conflictWith(EDITOR),
    });
  });

  it('is found when the deploy configuration enables the other package', async () => {
    const app = await bootPortal({
      loaded: ['example-twin-dynamic'],
      storedBeforeBoot: [],
      config: {
        ...withInstallationFile(),
        sonarqube: { baseUrl: 'https://sonarqube.example.com' },
      },
    });

    const same = await save(app, '${SONARQUBE_URL}');
    const other = await save(app, 'https://two.example.com');

    expect(same.body).toEqual({ status: 'OK' });
    expect(other.body.warnings).toEqual({
      conflictingConfigKeys: conflictWith('@example/twin'),
    });
  });

  it.each([
    ['sets the same value', 'https://two.example.com', false],
    ['is disabled', 'https://one.example.com', true],
  ])('gives no warning when the other package %s', async (_case, url1, off) => {
    const app = await bootPortal({
      loaded: [],
      storedBeforeBoot: [],
      configsBeforeBoot: row(TWIN, url1, off),
    });

    const answer = await save(app, 'https://two.example.com');

    expect(answer.body).toEqual({ status: 'OK' });
  });
});

describe('a screen package whose backend package is not installed', () => {
  beforeEach(() => {
    catalogFails = false;
  });

  const url = '/package/default/example-split/configuration';
  const install: Array<[string, (app: express.Express) => request.Test]> = [
    [
      'POST',
      app =>
        request(app)
          .post(url)
          .send({ configYaml: `package: ${SPLIT_FRONT}\ndisabled: false` }),
    ],
    [
      'PATCH',
      app => request(app).patch(`${url}/disable`).send({ disabled: false }),
    ],
  ];

  it.each(install)(
    'is stored by %s, and the answer names the backend',
    async (_method, send) => {
      const app = await bootPortal({ loaded: [], storedBeforeBoot: [] });

      const answer = await send(app);

      expect(answer.status).toBe(200);
      expect(answer.body).toEqual({
        status: 'OK',
        warnings: { missingBackendPackage: '@example/split-backend' },
      });
      const stored = await request(app).get(url).expect(200);
      expect(stored.body.configYaml).toContain(SPLIT_FRONT);
    },
  );

  it.each([
    ['is enabled in the record', [], false],
    ['already runs', ['example-split-backend-dynamic'], undefined],
  ])(
    'gives no warning when the backend %s',
    async (_case, loaded, disabled) => {
      const app = await bootPortal({
        loaded,
        storedBeforeBoot:
          disabled === undefined ? [] : [{ package: SPLIT_BACKEND, disabled }],
      });

      const answer = await install[0][1](app);

      expect(answer.body).toEqual({ status: 'OK' });
    },
  );

  it('warns when the record of the backend is disabled', async () => {
    const app = await bootPortal({
      loaded: [],
      storedBeforeBoot: [{ package: SPLIT_BACKEND, disabled: true }],
    });

    const answer = await install[0][1](app);

    expect(answer.body.warnings).toEqual({
      missingBackendPackage: '@example/split-backend',
    });
  });

  it('gives no warning when the screen is disabled', async () => {
    const app = await bootPortal({ loaded: [], storedBeforeBoot: [] });

    const answer = await request(app)
      .patch(`${url}/disable`)
      .send({ disabled: true });

    expect(answer.body).toEqual({ status: 'OK' });
  });
});

describe('an installation file that cannot be read', () => {
  it('leaves the portal running and answers a change with the reason', async () => {
    const config = withInstallationFile() as {
      extensions: { installation: { saveToSingleFile: { file: string } } };
    };
    const { file } = config.extensions.installation.saveToSingleFile;
    const content = `plugins:\n  - package: "${INSTALLED_NOW}\n`;
    fs.writeFileSync(file, content);

    const app = await bootPortal({ loaded: [], storedBeforeBoot: [], config });

    await request(app).get('/loaded-plugins').expect(200);
    const response = await request(app)
      .patch('/package/default/example-fresh/configuration/disable')
      .send({ disabled: false });
    expect(response.status).toBe(500);
    expect(response.text).toContain('Cannot read the installation file');
    expect(fs.readFileSync(file, 'utf-8')).toBe(content);
  });
});

describe('enabling a package that is already stored', () => {
  it.each([
    '/package/default/example-editor/configuration/disable',
    '/plugin/default/example-editor/configuration/disable',
  ])('keeps every stored field after PATCH %s', async url => {
    const app = await bootPortal({ loaded: [], storedBeforeBoot: [] });
    const stored = {
      package: EDITOR,
      disabled: false,
      integrity: 'sha512-example',
      pullPolicy: 'Always',
      pluginConfig: { sonarqube: { baseUrl: 'https://sonar.example.com' } },
    };
    await request(app)
      .post('/package/default/example-editor/configuration')
      .send({ configYaml: stringify(stored) })
      .expect(200);

    for (const disabled of [true, false]) {
      await request(app).patch(url).send({ disabled }).expect(200);

      const answer = await request(app).get(
        '/package/default/example-editor/configuration',
      );
      expect(parse(answer.body.configYaml)).toEqual([{ ...stored, disabled }]);
    }
  });

  it('adds the example configuration next to the stored fields', async () => {
    const app = await bootPortal({ loaded: [], storedBeforeBoot: [] });
    await request(app)
      .post('/package/default/example-editor/configuration')
      .send({
        configYaml: stringify({
          package: EDITOR,
          disabled: true,
          integrity: 'sha512-example',
        }),
      })
      .expect(200);

    await request(app)
      .patch('/package/default/example-editor/configuration/disable')
      .send({ disabled: false })
      .expect(200);

    const answer = await request(app).get(
      '/package/default/example-editor/configuration',
    );
    expect(parse(answer.body.configYaml)).toEqual([
      {
        package: EDITOR,
        disabled: false,
        integrity: 'sha512-example',
        pluginConfig: { sonarqube: { baseUrl: '${SONARQUBE_URL}' } },
      },
    ]);
  });
});

describe('extensions.installation.enabled', () => {
  const editorYaml = [
    `- package: ${EDITOR}`,
    '  disabled: false',
    '  pluginConfig:',
    '    sonarqube:',
    '      baseUrl: https://sonar.example.com',
    '',
  ].join('\n');
  const packageYaml = [`package: ${INSTALLED_NOW}`, 'disabled: false', ''].join(
    '\n',
  );
  const writes: Array<[string, (app: express.Express) => request.Test]> = [
    [
      'POST /plugin/:namespace/:name/configuration',
      app =>
        request(app)
          .post('/plugin/default/example-editor/configuration')
          .send({ configYaml: editorYaml }),
    ],
    [
      'PATCH /plugin/:namespace/:name/configuration/disable',
      app =>
        request(app)
          .patch('/plugin/default/example-editor/configuration/disable')
          .send({ disabled: false }),
    ],
    [
      'POST /package/:namespace/:name/configuration',
      app =>
        request(app)
          .post('/package/default/example-fresh/configuration')
          .send({ configYaml: packageYaml }),
    ],
    [
      'PATCH /package/:namespace/:name/configuration/disable',
      app =>
        request(app)
          .patch('/package/default/example-fresh/configuration/disable')
          .send({ disabled: false }),
    ],
  ];

  it.each(writes)(
    'refuses %s and stores nothing when it is false',
    async (_route, write) => {
      const app = await bootPortal({
        loaded: [],
        storedBeforeBoot: [],
        config: { extensions: { installation: { enabled: false } } },
      });

      const response = await write(app);

      expect(response.status).toBe(403);
      expect(response.body.error.message).toContain(
        'extensions.installation.enabled',
      );
      for (const url of [
        '/plugin/default/example-editor/configuration',
        '/package/default/example-fresh/configuration',
      ]) {
        const stored = await request(app).get(url).expect(200);
        expect(stored.body.configYaml).toBeUndefined();
      }
    },
  );

  it.each(writes)(
    'accepts %s when it is true or not set',
    async (_r, write) => {
      const enabled = await bootPortal({
        loaded: [],
        storedBeforeBoot: [],
        config: { extensions: { installation: { enabled: true } } },
      });
      expect((await write(enabled)).status).toBe(200);

      const notSet = await bootPortal({
        loaded: [],
        storedBeforeBoot: [],
        config: {},
      });
      expect((await write(notSet)).status).toBe(200);
    },
  );
});

describe('the permission to read the installation state', () => {
  beforeEach(() => {
    catalogFails = false;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const deciding = (decision: PolicyDecision) =>
    mockServices.permissions.mock({
      authorizeConditional: async requests => requests.map(() => decision),
    });
  const portal = (permissions: PermissionsService) =>
    bootPortal({
      loaded: ['example-fresh-dynamic', 'example-loaded-dynamic'],
      storedBeforeBoot: [
        { package: INSTALLED_NOW, disabled: false },
        { package: BROKEN, disabled: false },
      ],
      permissions,
    });

  it.each(['/loaded-plugins', '/pending-changes'])(
    'answers 403 on %s to a caller without it',
    async url => {
      const app = await portal(deciding({ result: AuthorizeResult.DENY }));

      const response = await request(app).get(url);

      expect(response.status).toBe(403);
      expect(response.body.error.message).toContain(
        'extensions.plugin.configuration.read',
      );
      expect(JSON.stringify(response.body)).not.toContain('example-');
    },
  );

  it('asks for extensions.plugin.configuration.read', async () => {
    const permissions = deciding({ result: AuthorizeResult.ALLOW });
    const app = await portal(permissions);

    await request(app).get('/loaded-plugins').expect(200);
    await request(app).get('/pending-changes').expect(200);

    const asked = permissions.authorizeConditional.mock.calls.map(
      ([[{ permission }]]) => permission.name,
    );
    expect(asked).toEqual([
      'extensions.plugin.configuration.read',
      'extensions.plugin.configuration.read',
    ]);
  });

  it('limits a conditional decision to the packages of the matching plugins', async () => {
    const app = await bootPortal({
      loaded: ['example-loaded-dynamic'],
      storedBeforeBoot: [
        { package: INSTALLED_NOW, disabled: false },
        { package: BROKEN, disabled: false },
      ],
      permissions: deciding({
        result: AuthorizeResult.CONDITIONAL,
        pluginId: 'extensions',
        resourceType: 'extensions-plugin',
        conditions: {
          rule: 'HAS_NAME',
          resourceType: 'extensions-plugin',
          params: { pluginNames: ['team-a'] },
        },
      }),
    });

    const pending = await request(app).get('/pending-changes').expect(200);
    expect(pending.body.failedInstalls).toEqual([INSTALLED_NOW]);
    const loaded = await request(app).get('/loaded-plugins').expect(200);
    expect(loaded.body).toEqual([]);
  });

  it('shows the loaded plugin of a plugin that matches a conditional decision', async () => {
    const app = await portal(
      deciding({
        result: AuthorizeResult.CONDITIONAL,
        pluginId: 'extensions',
        resourceType: 'extensions-plugin',
        conditions: {
          rule: 'HAS_NAME',
          resourceType: 'extensions-plugin',
          params: { pluginNames: ['team-a'] },
        },
      }),
    );

    const loaded = await request(app).get('/loaded-plugins').expect(200);

    expect(loaded.body.map((p: { name: string }) => p.name)).toEqual([
      'example-fresh-dynamic',
    ]);
  });

  const readableWhen = (rule: string, params: JsonObject): PolicyDecision => ({
    result: AuthorizeResult.CONDITIONAL,
    pluginId: 'extensions',
    resourceType: 'extensions-plugin',
    conditions: { rule, resourceType: 'extensions-plugin', params },
  });

  it('counts only the packages that a matching plugin is made of', async () => {
    const teamA = catalogPlugin('team-a', freshPackage);
    teamA.relations?.push({
      type: 'dependsOn',
      targetRef: 'package:default/example-broken',
    });
    jest
      .spyOn(extensionsApi, 'getPlugins')
      .mockResolvedValue({ items: [teamA], totalItems: 1, pageInfo: {} });
    const app = await bootPortal({
      loaded: [],
      storedBeforeBoot: [
        { package: INSTALLED_NOW, disabled: false },
        { package: BROKEN, disabled: false },
      ],
      permissions: deciding(
        readableWhen('HAS_NAME', { pluginNames: ['team-a'] }),
      ),
    });

    const pending = await request(app).get('/pending-changes').expect(200);

    expect(pending.body.failedInstalls).toEqual([INSTALLED_NOW]);
  });

  it.each<[string, string, JsonObject]>([
    ['name', 'HAS_NAME', { pluginNames: ['team-a'] }],
    ['title', 'HAS_NAME', { pluginNames: ['Team A'] }],
    [
      'annotation',
      'HAS_ANNOTATION',
      { annotation: 'example.org/team', value: 'a' },
    ],
  ])(
    'matches a plugin by %s with only the catalog fields that the check reads',
    async (_field, rule, params) => {
      const teamA = catalogPlugin(
        'team-a',
        freshPackage,
        catalogPackage(BROKEN, '@example/broken'),
      );
      teamA.metadata.title = 'Team A';
      teamA.metadata.annotations = { 'example.org/team': 'a' };
      // Answers with the fields of the request and nothing else, as the
      // catalog of a portal does.
      const catalog = new ExtensionsCatalogClient({
        catalogApi: new InMemoryCatalogClient({
          entities: [teamA, catalogPlugin('team-b'), ...catalogPackages],
        }),
      });
      const getPlugins = jest
        .spyOn(extensionsApi, 'getPlugins')
        .mockImplementation(query => catalog.getPlugins(query));
      const getPackages = jest
        .spyOn(extensionsApi, 'getPackages')
        // The in-memory catalog matches no filter key in camel case.
        .mockImplementation(({ fields }) => catalog.getPackages({ fields }));
      const app = await portal(deciding(readableWhen(rule, params)));

      const loaded = await request(app).get('/loaded-plugins').expect(200);

      expect(loaded.body.map((p: { name: string }) => p.name)).toEqual([
        'example-fresh-dynamic',
      ]);
      expect(getPlugins.mock.calls.map(([query]) => query.fields)).toEqual([
        [
          'metadata.name',
          'metadata.title',
          'metadata.annotations',
          'relations',
        ],
      ]);
      expect(getPackages.mock.calls.map(([query]) => query.fields)).toEqual([
        [
          'kind',
          'metadata.name',
          'metadata.namespace',
          'spec.packageName',
          'spec.dynamicArtifact',
        ],
      ]);
      const pending = await request(app).get('/pending-changes').expect(200);
      expect(pending.body.failedInstalls).toEqual([BROKEN]);
    },
  );

  it('shows everything in a portal without the permission framework', async () => {
    const app = await portal(
      ServerPermissionClient.fromConfig(mockServices.rootConfig(), {
        discovery: mockServices.discovery(),
        auth: mockServices.auth(),
      }),
    );

    const loaded = await request(app).get('/loaded-plugins').expect(200);
    expect(loaded.body).toHaveLength(2);
    const pending = await request(app).get('/pending-changes').expect(200);
    expect(pending.body.failedInstalls).toEqual([BROKEN]);
  });
});

describe('a configuration that reads environment variables the portal does not have', () => {
  const readsUrl = (indent: string) => [
    `${indent}disabled: false`,
    `${indent}pluginConfig:`,
    `${indent}  sonarqube:`,
    `${indent}    baseUrl: \${SONARQUBE_URL}`,
    '',
  ];
  const writes: Array<[string, (app: express.Express) => request.Test]> = [
    [
      'POST /plugin/:namespace/:name/configuration',
      app =>
        request(app)
          .post('/plugin/default/example-editor/configuration')
          .send({
            configYaml: [`- package: ${EDITOR}`, ...readsUrl('  ')].join('\n'),
          }),
    ],
    [
      'PATCH /plugin/:namespace/:name/configuration/disable',
      app =>
        request(app)
          .patch('/plugin/default/example-editor/configuration/disable')
          .send({ disabled: false }),
    ],
    [
      'POST /package/:namespace/:name/configuration',
      app =>
        request(app)
          .post('/package/default/example-editor/configuration')
          .send({
            configYaml: [`package: ${EDITOR}`, ...readsUrl('')].join('\n'),
          }),
    ],
    [
      'PATCH /package/:namespace/:name/configuration/disable',
      app =>
        request(app)
          .patch('/package/default/example-editor/configuration/disable')
          .send({ disabled: false }),
    ],
  ];

  afterEach(() => {
    delete process.env.SONARQUBE_URL;
  });

  it.each(writes)(
    'is stored by %s, and the answer and the log name the variables',
    async (_route, write) => {
      const logger = mockServices.logger.mock();
      const app = await bootPortal({
        loaded: [],
        storedBeforeBoot: [],
        logger,
      });

      const response = await write(app);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        status: 'OK',
        warnings: { missingEnvironmentVariables: ['SONARQUBE_URL'] },
      });
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining('SONARQUBE_URL'),
      );
      const stored = await request(app)
        .get('/plugin/default/example-editor/configuration')
        .expect(200);
      expect(stored.body.configYaml).toContain('baseUrl: ${SONARQUBE_URL}');
    },
  );

  it.each(writes)(
    'gives no warning on %s when the variable is set',
    async (_route, write) => {
      process.env.SONARQUBE_URL = 'https://sonar.example.com';
      const logger = mockServices.logger.mock();
      const app = await bootPortal({
        loaded: [],
        storedBeforeBoot: [],
        logger,
      });

      const response = await write(app);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ status: 'OK' });
      expect(logger.warn).not.toHaveBeenCalled();
    },
  );

  it('gives no warning when the package is disabled', async () => {
    const app = await bootPortal({ loaded: [], storedBeforeBoot: [] });
    const setDisabled = (disabled: boolean) =>
      request(app)
        .patch('/package/default/example-editor/configuration/disable')
        .send({ disabled });
    await setDisabled(false).expect(200);

    const response = await setDisabled(true);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'OK' });
    const stored = await request(app)
      .get('/package/default/example-editor/configuration')
      .expect(200);
    expect(stored.body.configYaml).toContain('disabled: true');
    expect(stored.body.configYaml).toContain('baseUrl: ${SONARQUBE_URL}');
  });

  it.each(writes)(
    'is stored by %s, and the answer is OK, when it cannot be read back for the check',
    async (_route, write) => {
      const logger = mockServices.logger.mock();
      const app = await bootPortal({
        loaded: [],
        storedBeforeBoot: [],
        logger,
      });
      const read = jest
        .spyOn(InstallationDataService.prototype, 'getPackageConfig')
        .mockRejectedValue(new Error('storage unavailable'));

      const response = await write(app);

      read.mockRestore();
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ status: 'OK' });
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringMatching(/could not be checked.*storage unavailable/),
      );
      const stored = await request(app)
        .get('/package/default/example-editor/configuration')
        .expect(200);
      expect(stored.body.configYaml).toContain(EDITOR);
    },
  );
});

describe('extensions.installation.saveToSingleFile.file', () => {
  const key = 'extensions.installation.saveToSingleFile.file';
  const changes: Array<[string, boolean]> = [
    ['/plugin/default/example-fresh-plugin/configuration/disable', false],
    ['/package/default/example-fresh/configuration/disable', false],
    ['/package/default/example-fresh/configuration/disable', true],
  ];

  it.each(changes)(
    'is named in the answer of PATCH %s with disabled: %s when it is not set, and the change stays in the database',
    async (url, disabled) => {
      const app = await bootPortal({
        loaded: [],
        storedBeforeBoot: [],
        config: {},
      });

      const response = await request(app).patch(url).send({ disabled });

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        status: 'OK',
        warnings: { missingConfigurationKey: key },
      });
      const stored = await request(app)
        .get('/package/default/example-fresh/configuration')
        .expect(200);
      expect(stored.body.configYaml).toContain(INSTALLED_NOW);
    },
  );

  it('is named in the log when the backend starts without it', async () => {
    const start = async (data: JsonObject) => {
      const logger = mockServices.logger.mock();
      await InstallationDataService.create({
        config: mockServices.rootConfig({ data }),
        extensionsApi: extensionsApi as ExtensionsApi,
        logger,
        database: mockServices.database({
          knex: await databases.init('SQLITE_3'),
        }),
      });
      return logger;
    };

    expect((await start({})).warn).toHaveBeenCalledWith(
      expect.stringContaining(key),
    );
    expect((await start(withInstallationFile())).warn).not.toHaveBeenCalled();
  });
});

describe('POST /package/:namespace/:name/configuration without pluginConfig', () => {
  const url = '/package/default/example-editor/configuration';
  const configYaml = `package: "${EDITOR}"\ndisabled: false`;

  it('stores the example config and names the variables it reads', async () => {
    const app = await bootPortal({ loaded: [], storedBeforeBoot: [] });

    const answer = await request(app)
      .post(url)
      .send({ configYaml })
      .expect(200);

    expect(answer.body.warnings).toEqual({
      missingEnvironmentVariables: ['SONARQUBE_URL'],
    });
    const stored = await request(app).get(url).expect(200);
    expect(stored.body.configYaml).toContain('baseUrl: ${SONARQUBE_URL}');
  });

  it('keeps the pluginConfig stored under an older reference instead of the example', async () => {
    const older = EDITOR.replace(':1.0.0', ':0.9.0');
    const app = await bootPortal({
      loaded: [],
      storedBeforeBoot: [],
      configsBeforeBoot: {
        [older]: `package: ${older}\npluginConfig:\n  sonarqube:\n    baseUrl: https://typed.example.com\n`,
      },
    });

    await request(app).post(url).send({ configYaml }).expect(200);

    const stored = await request(app).get(url).expect(200);
    expect(stored.body.configYaml).toContain('https://typed.example.com');
  });

  it('installs a package whose catalog entity has no example', async () => {
    const app = await bootPortal({ loaded: [], storedBeforeBoot: [] });

    await request(app)
      .post('/package/default/example-fresh/configuration')
      .send({ configYaml: `package: ${INSTALLED_NOW}\ndisabled: false` })
      .expect(200);
  });

  it('answers 400 to YAML with a syntax error', async () => {
    const app = await bootPortal({ loaded: [], storedBeforeBoot: [] });

    const refused = await request(app)
      .post(url)
      .send({
        configYaml: `package: ${EDITOR}\npluginConfig:\n  a: \${SONARQUBE_URL}\n  a: b`,
      });

    expect(refused.status).toBe(400);
    expect(refused.body.error.message).toMatch(/^Invalid YAML at line 4/);
  });
});
