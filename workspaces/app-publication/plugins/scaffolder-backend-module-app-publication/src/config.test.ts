import { ConfigReader } from '@backstage/config';
import {
  readAppPublicationConfig,
  readAutoMergeConfig,
  readInitiatorMaintainerConfig,
  readCommitChecksConfig,
} from './config';

const read = (appPublication: Record<string, unknown>) =>
  readAppPublicationConfig(new ConfigReader({ appPublication } as never));

describe('readAppPublicationConfig', () => {
  it('applies the defaults once the project path prefix is given', () => {
    const settings = read({ projectPathPrefix: 'example-org' });

    expect(settings).toEqual({
      projectPathPrefix: 'example-org',
      deployJobName: 'deploy',
      deployResultArtifact: 'smoke-result.json',
      acceptDeployWithoutResult: false,
      contractJobName: 'contract',
      contractResultArtifact: 'contract-result.json',
      conflictMarkersJobName: 'conflict-markers',
      renderJobName: 'render',
      knownJobNames: ['secrets:gitleaks'],
      maxWaitSeconds: 20,
      pollIntervalSeconds: 5,
      maxArtifactBytes: 65536,
      failedJobLogLines: 40,
      addressLinkType: 'app-address',
      dashboardAnnotation: 'grafana/overview-dashboard',
      environments: ['dev'],
      readAll: false,
    });
  });

  it('reads readAll as off by default, and on only when it is true', () => {
    expect(read({ projectPathPrefix: 'example-org' }).readAll).toBe(false);
    expect(
      read({ projectPathPrefix: 'example-org', readAll: true }).readAll,
    ).toBe(true);
  });

  it('refuses a readAll that is not a boolean', () => {
    expect(() =>
      read({ projectPathPrefix: 'example-org', readAll: 'yes' }),
    ).toThrow(/readAll/);
  });

  it('refuses a missing block, which has no project path prefix', () => {
    expect(() => readAppPublicationConfig(new ConfigReader({}))).toThrow(
      /projectPathPrefix/,
    );
  });

  it.each([
    ['a missing prefix', {}],
    ['a prefix with a leading slash', { projectPathPrefix: '/example-org' }],
    ['a prefix with a trailing slash', { projectPathPrefix: 'example-org/' }],
    [
      'a prefix with a .. segment',
      { projectPathPrefix: 'example-org/../other' },
    ],
    [
      'a prefix with a character outside the path set',
      { projectPathPrefix: 'example org' },
    ],
    [
      'maxWaitSeconds 0',
      { projectPathPrefix: 'example-org', maxWaitSeconds: 0 },
    ],
    [
      'maxWaitSeconds 271',
      { projectPathPrefix: 'example-org', maxWaitSeconds: 271 },
    ],
    [
      'a poll interval not below the wait',
      {
        projectPathPrefix: 'example-org',
        maxWaitSeconds: 10,
        pollIntervalSeconds: 10,
      },
    ],
    [
      'acceptDeployWithoutResult that is not a boolean',
      { projectPathPrefix: 'example-org', acceptDeployWithoutResult: 'yes' },
    ],
    ['an unknown key', { projectPathPrefix: 'example-org', unknownKey: true }],
    [
      'a job name with a space',
      { projectPathPrefix: 'example-org', deployJobName: 'deploy job' },
    ],
    [
      'a render job name with a space',
      { projectPathPrefix: 'example-org', renderJobName: 'render job' },
    ],
    [
      'a known job name with a space',
      { projectPathPrefix: 'example-org', knownJobNames: ['tofu fmt'] },
    ],
    [
      'a known job name with a character outside the set',
      { projectPathPrefix: 'example-org', knownJobNames: ['tofu`fmt'] },
    ],
    [
      'a log of 0 lines',
      { projectPathPrefix: 'example-org', failedJobLogLines: 0 },
    ],
    [
      'an artifact cap below 1024 bytes',
      { projectPathPrefix: 'example-org', maxArtifactBytes: 512 },
    ],
  ])('refuses %s', (_label, value) => {
    expect(() => read(value)).toThrow();
  });

  it('takes the known job names as given, and accepts an empty list', () => {
    expect(
      read({
        projectPathPrefix: 'example-org',
        knownJobNames: ['tofu:fmt', 'test/unit'],
      }).knownJobNames,
    ).toEqual(['tofu:fmt', 'test/unit']);
    expect(
      read({ projectPathPrefix: 'example-org', knownJobNames: [] })
        .knownJobNames,
    ).toEqual([]);
  });

  it('accepts the longest wait the portal may use', () => {
    expect(
      read({ projectPathPrefix: 'example-org', maxWaitSeconds: 270 })
        .maxWaitSeconds,
    ).toBe(270);
  });

  it('accepts an auto-merge block beside the status settings, which are read as before', () => {
    const settings = read({
      projectPathPrefix: 'example-org',
      autoMerge: { allowedProjects: ['example-org/example-app'] },
    });

    expect(settings.projectPathPrefix).toBe('example-org');
    expect(settings.deployJobName).toBe('deploy');
  });

  it('accepts an initiator-maintainer block beside the status settings', () => {
    const settings = read({
      projectPathPrefix: 'example-org',
      initiatorMaintainer: { allowedGroups: ['example-org'] },
    });

    expect(settings.projectPathPrefix).toBe('example-org');
  });
});

const readAutoMerge = (autoMerge: unknown) =>
  readAutoMergeConfig(
    new ConfigReader({ appPublication: { autoMerge } } as never),
  );

describe('readAutoMergeConfig', () => {
  it('has no project to arm when the block is absent', () => {
    expect(readAutoMergeConfig(new ConfigReader({}))).toEqual({
      allowedProjects: [],
    });
  });

  it('takes the listed project paths as GitLab writes them, case included', () => {
    expect(
      readAutoMerge({
        allowedProjects: ['Example-Org/Example-App', 'example-org/apps/a-b'],
      }),
    ).toEqual({
      allowedProjects: ['Example-Org/Example-App', 'example-org/apps/a-b'],
    });
  });

  it('keeps the source branch prefixes when the block sets them', () => {
    expect(
      readAutoMerge({
        allowedProjects: ['example-org/example-app'],
        sourceBranchPrefixes: ['create-app/'],
      }),
    ).toEqual({
      allowedProjects: ['example-org/example-app'],
      sourceBranchPrefixes: ['create-app/'],
    });
  });

  it.each([
    ['a project path with one segment', { allowedProjects: ['example-app'] }],
    [
      'a project path with a leading slash',
      { allowedProjects: ['/example-org/example-app'] },
    ],
    [
      'a project path with a trailing slash',
      { allowedProjects: ['example-org/example-app/'] },
    ],
    [
      'a project path with a .. segment',
      { allowedProjects: ['example-org/../example-app'] },
    ],
    ['an empty project path', { allowedProjects: [''] }],
    [
      'a list of prefixes that is empty',
      {
        allowedProjects: ['example-org/example-app'],
        sourceBranchPrefixes: [],
      },
    ],
    [
      'an empty prefix',
      {
        allowedProjects: ['example-org/example-app'],
        sourceBranchPrefixes: [''],
      },
    ],
    [
      'an unknown key',
      { allowedProjects: ['example-org/example-app'], unknownKey: true },
    ],
  ])('refuses %s', (_label, value) => {
    expect(() => readAutoMerge(value)).toThrow(/appPublication\.autoMerge/);
  });
});

const readInitiatorMaintainer = (initiatorMaintainer: unknown) =>
  readInitiatorMaintainerConfig(
    new ConfigReader({ appPublication: { initiatorMaintainer } } as never),
  );

describe('readInitiatorMaintainerConfig', () => {
  it('has no group when the block is absent', () => {
    expect(readInitiatorMaintainerConfig(new ConfigReader({}))).toEqual({
      allowedGroups: [],
    });
  });

  it('takes the listed group paths as written, nested ones included', () => {
    expect(
      readInitiatorMaintainer({
        allowedGroups: ['example-org', 'Example-Org/skills'],
      }),
    ).toEqual({ allowedGroups: ['example-org', 'Example-Org/skills'] });
  });

  it.each([
    ['a group path with a leading slash', { allowedGroups: ['/example-org'] }],
    ['a group path with a trailing slash', { allowedGroups: ['example-org/'] }],
    ['a group path with a .. segment', { allowedGroups: ['example-org/..'] }],
    ['an empty group path', { allowedGroups: [''] }],
    ['an unknown key', { allowedGroups: ['example-org'], accessLevel: 50 }],
  ])('refuses %s', (_label, value) => {
    expect(() => readInitiatorMaintainer(value)).toThrow(
      /appPublication\.initiatorMaintainer/,
    );
  });
});

const readCommitChecks = (commitChecks: unknown) =>
  readCommitChecksConfig(
    new ConfigReader({ appPublication: { commitChecks } } as never),
  );

describe('readCommitChecksConfig', () => {
  it('has no group when the block is absent', () => {
    expect(readCommitChecksConfig(new ConfigReader({}))).toEqual({
      allowedGroups: [],
    });
  });

  it('takes the listed group paths as written', () => {
    expect(readCommitChecks({ allowedGroups: ['example-org/skills'] })).toEqual(
      { allowedGroups: ['example-org/skills'] },
    );
  });

  it.each([
    ['a group path with a trailing slash', { allowedGroups: ['example-org/'] }],
    ['an unknown key', { allowedGroups: ['example-org'], logLines: 10 }],
  ])('refuses %s', (_label, value) => {
    expect(() => readCommitChecks(value)).toThrow(
      /appPublication\.commitChecks/,
    );
  });
});
