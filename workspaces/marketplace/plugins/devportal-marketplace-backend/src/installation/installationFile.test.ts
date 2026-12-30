import { mockServices, TestDatabases } from '@backstage/backend-test-utils';
import type { ExtensionsApi } from '@red-hat-developer-hub/backstage-plugin-extensions-common';
import fs from 'fs';
import type { Knex } from 'knex';
import os from 'os';
import path from 'path';
import { parse } from 'yaml';

import { InstallationDataService } from './InstallationDataService';

const databases = TestDatabases.create({ ids: ['SQLITE_3'] });

const TABLE = 'marketplace_installations';
const FIRST = 'oci://quay.io/example-org/first:1.0.0!first';
const SECOND = 'oci://quay.io/example-org/second:1.0.0!second';

describe('the installation file at the first start with a database', () => {
  let folder: string;
  let file: string;
  let knex: Knex;

  beforeEach(async () => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'marketplace-file-'));
    file = path.join(folder, 'extensions-install.yaml');
    knex = await databases.init('SQLITE_3');
  });

  afterEach(() => {
    fs.rmSync(folder, { recursive: true, force: true });
  });

  const start = async () => {
    const logger = mockServices.logger.mock();
    const service = await InstallationDataService.create({
      config: mockServices.rootConfig({
        data: { extensions: { installation: { saveToSingleFile: { file } } } },
      }),
      extensionsApi: {} as ExtensionsApi,
      logger,
      database: mockServices.database({ knex }),
    });
    return { service, logger };
  };

  const unreadable: Array<[string, string, string]> = [
    [
      'an open quote',
      `plugins:\n  - package: ${FIRST}\n    disabled: false\n  - package: "${SECOND}\n    disabled: false\n`,
      'Invalid YAML at line 4, column 14',
    ],
    [
      "no 'plugins' list",
      `includes:\n  - dynamic-plugins.default.yaml\n`,
      "'plugins' field must be a list",
    ],
    [
      'an entry that is not a map',
      `plugins:\n  - package: ${FIRST}\n  - ${SECOND}\n`,
      'package item must be a map',
    ],
    [
      'an entry without a package',
      `plugins:\n  - package: ${FIRST}\n  - disabled: true\n`,
      "'package' field in package item must be a non-empty string",
    ],
    [
      'a package listed twice',
      `plugins:\n  - package: ${FIRST}\n    disabled: true\n  - package: ${FIRST}\n    disabled: false\n`,
      `package '${FIRST}' is listed more than once`,
    ],
    [
      'an alias without its anchor',
      `plugins:\n  - package: ${FIRST}\n    pluginConfig:\n      app: *missing\n`,
      'an alias cannot be resolved',
    ],
  ];

  it.each(unreadable)(
    'stays untouched when it has %s, and the error names the file and the problem',
    async (_title, content, problem) => {
      fs.writeFileSync(file, content);

      const { service, logger } = await start();

      expect(fs.readFileSync(file, 'utf-8')).toBe(content);
      expect(service.getInitializationError()).toMatchObject({
        reason: 'INVALID_CONFIG',
      });
      const { message } = service.getInitializationError()!;
      expect(message).toContain(file);
      expect(message).toContain(problem);
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining(message),
      );
      expect(await knex(TABLE).select()).toEqual([]);

      await expect(service.setPackageDisabled(FIRST, true)).rejects.toThrow();
      expect(fs.readFileSync(file, 'utf-8')).toBe(content);
    },
  );

  it.each(['*example-secret', '> example-secret'])(
    'gives an error without the values of the file when it has the value %s',
    async value => {
      fs.writeFileSync(
        file,
        `plugins:\n  - package: ${FIRST}\n    pluginConfig:\n      token: ${value}\n`,
      );

      const { service, logger } = await start();

      expect(service.getInitializationError()!.message).toContain(file);
      expect(
        JSON.stringify([
          service.getInitializationError()!.message,
          logger.warn.mock.calls,
          logger.error.mock.calls,
        ]),
      ).not.toContain('example-secret');
    },
  );

  it('is read into the database once it is corrected', async () => {
    fs.writeFileSync(file, `plugins:\n  - package: "${FIRST}\n`);
    await start();
    fs.writeFileSync(file, `plugins:\n  - package: "${FIRST}"\n`);

    const { service } = await start();

    expect(service.getInitializationError()).toBeUndefined();
    expect(await service.getAllInstalledPackages()).toEqual([
      expect.objectContaining({ package: FIRST }),
    ]);
  });

  it('keeps every field of every entry, with the values of its aliases', async () => {
    fs.writeFileSync(
      file,
      [
        'plugins:',
        `  - package: ${FIRST}`,
        '    disabled: true',
        '    integrity: sha512-example',
        '    pluginConfig:',
        '      app: &shared',
        '        title: Example',
        `  - package: ${SECOND}`,
        '    disabled: false',
        '    pluginConfig:',
        '      app: *shared',
        '',
      ].join('\n'),
    );

    const { service } = await start();

    expect(service.getInitializationError()).toBeUndefined();
    expect(parse(fs.readFileSync(file, 'utf-8'))).toEqual({
      plugins: [
        {
          package: FIRST,
          disabled: true,
          integrity: 'sha512-example',
          pluginConfig: { app: { title: 'Example' } },
        },
        {
          package: SECOND,
          disabled: false,
          pluginConfig: { app: { title: 'Example' } },
        },
      ],
    });
  });

  it('reads an entry whose configuration is an alias of another one', async () => {
    fs.writeFileSync(
      file,
      [
        'plugins:',
        `  - package: ${FIRST}`,
        '    pluginConfig: &shared',
        '      title: Example',
        `  - package: ${SECOND}`,
        '    pluginConfig: *shared',
        '',
      ].join('\n'),
    );

    const { service } = await start();

    expect(service.getInitializationError()).toBeUndefined();
    expect(parse(fs.readFileSync(file, 'utf-8'))).toEqual({
      plugins: [
        { package: FIRST, pluginConfig: { title: 'Example' } },
        { package: SECOND, pluginConfig: { title: 'Example' } },
      ],
    });
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['made only of comments', '# Example\n'],
    ['a list without entries', 'plugins:\n'],
  ])('is created with an empty list when it is %s', async (_title, content) => {
    if (content !== undefined) fs.writeFileSync(file, content);

    const { service } = await start();

    expect(service.getInitializationError()).toBeUndefined();
    expect(parse(fs.readFileSync(file, 'utf-8'))).toEqual({ plugins: [] });
  });

  it('is read by two backends that start together', async () => {
    fs.writeFileSync(file, `plugins:\n  - package: ${FIRST}\n`);
    // Both backends find the migrations already applied.
    fs.renameSync(file, `${file}.later`);
    await start();
    fs.renameSync(`${file}.later`, file);

    const started = await Promise.all([start(), start()]);

    for (const { service, logger } of started) {
      expect(logger.warn).not.toHaveBeenCalled();
      expect(await service.getAllInstalledPackages()).toHaveLength(1);
    }
  });
});
