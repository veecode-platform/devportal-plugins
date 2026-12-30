/**
 * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License").
 * You may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {
  CostExplorerClient,
  GetCostAndUsageCommand,
} from '@aws-sdk/client-cost-explorer';
import { mockClient } from 'aws-sdk-client-mock';
import { DatabaseService } from '@backstage/backend-plugin-api';
import { mockServices, TestDatabases } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { AwsCredentialsManager } from '@backstage/integration-aws-node';
import { readCostInsightsAwsConfig } from '../config';
import { memoryCache } from './fixtures';
import { createCostPerAppSourceFromConfig, CostPerAppServices } from './wiring';

const costExplorerMock = mockClient(CostExplorerClient);
const databases = TestDatabases.create({ ids: ['SQLITE_3'] });
const MONTH = '2026-11';

/** The plugin config; the OpenCost and Thanos addresses are set unless a test turns one off. */
function configWith(
  costExplorer: Record<string, string>,
  sources: { opencost?: boolean; thanos?: boolean } = {},
  usage: Record<string, string | number> = {
    databaseVcpus: 2,
    volumeStorageClass: 'efs-example',
  },
) {
  const { opencost = true, thanos = true } = sources;
  return readCostInsightsAwsConfig(
    new ConfigReader({
      aws: {
        costInsights: {
          costExplorer,
          usage,
          ...(opencost
            ? { opencost: { baseUrl: 'http://opencost.example' } }
            : {}),
          ...(thanos ? { thanos: { baseUrl: 'http://thanos.example' } } : {}),
        },
      },
    }),
  );
}

function credentialsStub() {
  return {
    getCredentialProvider: jest.fn().mockResolvedValue({
      sdkCredentialProvider: async () => ({
        accessKeyId: 'id',
        secretAccessKey: 'secret',
        sessionToken: 'session',
      }),
    }),
  };
}

function servicesWith(
  database: { getClient: () => Promise<unknown> },
  cache = memoryCache(),
) {
  const scheduler = mockServices.scheduler.mock({ scheduleTask: jest.fn() });
  const services: CostPerAppServices = {
    database: database as unknown as DatabaseService,
    scheduler,
    logger: mockServices.logger.mock(),
    cache,
  };
  return { services, scheduler };
}

/** The task the wiring registered, with the callback the scheduler would run. */
function scheduledTask(scheduler: { scheduleTask: unknown }) {
  const [task] = (scheduler.scheduleTask as jest.Mock).mock.calls[0];
  return task as { scope?: string; fn: (signal: AbortSignal) => Promise<void> };
}

// Wires the source from config, asks for a month with every HTTP source
// offline, and returns the filter of the bill request and the credentials
// manager. The bill is requested alongside the other sources, so the month
// failing does not stop it.
async function billRequestWith(costExplorer: Record<string, string>) {
  const knex = await databases.init('SQLITE_3');
  const { services } = servicesWith({ getClient: async () => knex });
  const credentials = credentialsStub();

  const source = await createCostPerAppSourceFromConfig(
    configWith(costExplorer),
    credentials as unknown as AwsCredentialsManager,
    services,
  );
  await source.getReport(MONTH).catch(() => undefined);

  const [call] = costExplorerMock.commandCalls(GetCostAndUsageCommand);
  const client = call.thisValue as CostExplorerClient;
  return {
    filter: call.args[0].input.Filter,
    credentialsManager: credentials,
    credentials: await client.config.credentials(),
  };
}

describe('createCostPerAppSourceFromConfig', () => {
  beforeEach(() => {
    costExplorerMock.reset();
    costExplorerMock.on(GetCostAndUsageCommand).resolves({ ResultsByTime: [] });
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('offline'));
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('calls Cost Explorer as the credentials account and splits the linked account bill', async () => {
    const { filter, credentialsManager, credentials } = await billRequestWith({
      accountId: '111111111111',
      linkedAccountId: '222222222222',
    });

    expect(credentialsManager.getCredentialProvider).toHaveBeenCalledWith({
      accountId: '111111111111',
    });
    expect(credentials).toMatchObject({
      accessKeyId: 'id',
      sessionToken: 'session',
    });
    expect(filter).toEqual({
      Dimensions: { Key: 'LINKED_ACCOUNT', Values: ['222222222222'] },
    });
  });

  it('never filters the bill by the credentials account, and reads the whole bill without a linked account', async () => {
    const { filter } = await billRequestWith({ accountId: '111111111111' });

    expect(filter).toBeUndefined();
  });

  it('with OpenCost and Thanos configured, creates the usage table and schedules the refresh every hour', async () => {
    const knex = await databases.init('SQLITE_3');
    const { services, scheduler } = servicesWith({
      getClient: async () => knex,
    });

    await createCostPerAppSourceFromConfig(
      configWith({}),
      credentialsStub() as unknown as AwsCredentialsManager,
      services,
    );

    expect(await knex.schema.hasTable('cost_per_app_days')).toBe(true);
    expect(scheduler.scheduleTask).toHaveBeenCalledTimes(1);
    expect(scheduler.scheduleTask).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'cost-per-app-usage-days',
        frequency: { hours: 1 },
      }),
    );
  });

  it('registers the refresh task without a local scope, so one replica runs it', async () => {
    const knex = await databases.init('SQLITE_3');
    const { services, scheduler } = servicesWith({
      getClient: async () => knex,
    });

    await createCostPerAppSourceFromConfig(
      configWith({}),
      credentialsStub() as unknown as AwsCredentialsManager,
      services,
    );

    expect(scheduledTask(scheduler).scope).not.toBe('local');
  });

  it('when the scheduler has already cancelled the refresh, asks no source, stores nothing, and logs it as aborted', async () => {
    const knex = await databases.init('SQLITE_3');
    const { services, scheduler } = servicesWith({
      getClient: async () => knex,
    });
    await createCostPerAppSourceFromConfig(
      configWith({}),
      credentialsStub() as unknown as AwsCredentialsManager,
      services,
    );
    const cancelled = new AbortController();
    cancelled.abort();

    await scheduledTask(scheduler).fn(cancelled.signal);

    expect(fetch).not.toHaveBeenCalled();
    const [{ count }] = await knex('cost_per_app_days').count({ count: '*' });
    expect(Number(count)).toBe(0);
    expect(services.logger.info).toHaveBeenCalledWith(
      'cost per app: usage days refreshed',
      expect.objectContaining({ stored: 'none', aborted: 'yes' }),
    );
  });

  it('logs a failed refresh instead of throwing it to the scheduler, whose task status any signed-in user can read', async () => {
    const knex = await databases.init('SQLITE_3');
    const { services, scheduler } = servicesWith({
      getClient: async () => knex,
    });
    await createCostPerAppSourceFromConfig(
      configWith({}),
      credentialsStub() as unknown as AwsCredentialsManager,
      services,
    );
    await knex.schema.dropTable('cost_per_app_days');

    await expect(
      scheduledTask(scheduler).fn(new AbortController().signal),
    ).resolves.toBeUndefined();
    expect(services.logger.error).toHaveBeenCalledWith(
      'cost per app: usage refresh failed',
      expect.objectContaining({ error: expect.any(String) }),
    );
  });

  it("does not serve one credentials account's cached bill to another sharing the cache", async () => {
    const cache = memoryCache(new Map());
    const sourceFor = async (accountId: string) => {
      const knex = await databases.init('SQLITE_3');
      const { services } = servicesWith({ getClient: async () => knex }, cache);
      return createCostPerAppSourceFromConfig(
        configWith({ accountId }),
        credentialsStub() as unknown as AwsCredentialsManager,
        services,
      );
    };

    await (await sourceFor('111111111111')).getReport(MONTH);
    await (await sourceFor('222222222222')).getReport(MONTH);

    expect(costExplorerMock.commandCalls(GetCostAndUsageCommand)).toHaveLength(
      2,
    );
  });

  it('keeps the month bill in the cache, so a second report of the month does not ask Cost Explorer again', async () => {
    const knex = await databases.init('SQLITE_3');
    const { services } = servicesWith({ getClient: async () => knex });
    const source = await createCostPerAppSourceFromConfig(
      configWith({ accountId: '111111111111' }),
      credentialsStub() as unknown as AwsCredentialsManager,
      services,
    );

    await source.getReport(MONTH);
    await source.getReport(MONTH);

    expect(costExplorerMock.commandCalls(GetCostAndUsageCommand)).toHaveLength(
      1,
    );
  });

  it.each([
    ['neither address', { opencost: false, thanos: false }],
    ['only the OpenCost address', { opencost: true, thanos: false }],
    ['only the Thanos address', { opencost: false, thanos: true }],
  ])(
    'with %s, touches neither the database nor the scheduler, and every cluster line is unmeasured',
    async (_label, sources) => {
      const getClient = jest.fn();
      const { services, scheduler } = servicesWith({ getClient });

      const source = await createCostPerAppSourceFromConfig(
        configWith({}, sources),
        credentialsStub() as unknown as AwsCredentialsManager,
        services,
      );
      const report = await source.getReport(MONTH);

      expect(getClient).not.toHaveBeenCalled();
      expect(scheduler.scheduleTask).not.toHaveBeenCalled();
      expect(report.coverage.clusterDays).toBe(0);
      expect(report.rows).toEqual([]);
    },
  );

  it('names the vCPU count in the log when it is not set, since the database line needs it', async () => {
    const knex = await databases.init('SQLITE_3');
    const { services } = servicesWith({ getClient: async () => knex });

    await createCostPerAppSourceFromConfig(
      configWith({}, {}, { volumeStorageClass: 'efs-example' }),
      credentialsStub() as unknown as AwsCredentialsManager,
      services,
    );

    expect(services.logger.warn).toHaveBeenCalledTimes(1);
    expect(services.logger.warn).toHaveBeenCalledWith(
      'cost per app: aws.costInsights.usage.databaseVcpus is not set. Lines that need it: database',
    );
  });

  it('names the storage class in the log when it is not set, since the files line needs it', async () => {
    const knex = await databases.init('SQLITE_3');
    const { services } = servicesWith({ getClient: async () => knex });

    await createCostPerAppSourceFromConfig(
      configWith({}, {}, { databaseVcpus: 2 }),
      credentialsStub() as unknown as AwsCredentialsManager,
      services,
    );

    expect(services.logger.warn).toHaveBeenCalledTimes(1);
    expect(services.logger.warn).toHaveBeenCalledWith(
      'cost per app: aws.costInsights.usage.volumeStorageClass is not set. Lines that need it: files',
    );
  });

  it.each([
    ['only the OpenCost address', { thanos: false }, ['thanos.baseUrl']],
    ['only the Thanos address', { opencost: false }, ['opencost.baseUrl']],
    ['neither address', { opencost: false, thanos: false }, []],
    ['both addresses', {}, []],
  ])(
    'with %s, the log names the address that is missing next to the other one',
    async (_label, sources, expected) => {
      const knex = await databases.init('SQLITE_3');
      const { services } = servicesWith({ getClient: async () => knex });

      await createCostPerAppSourceFromConfig(
        configWith({}, sources),
        credentialsStub() as unknown as AwsCredentialsManager,
        services,
      );

      const warnings = (services.logger.warn as jest.Mock).mock.calls.map(
        ([message]) => message,
      );
      expect(warnings).toEqual(
        expected.map(
          key =>
            `cost per app: aws.costInsights.${key} is not set. Lines that need it: cluster, database, files`,
        ),
      );
    },
  );
});
