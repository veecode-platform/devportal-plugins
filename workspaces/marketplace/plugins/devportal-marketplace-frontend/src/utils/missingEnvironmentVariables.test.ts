import {
  getSourceCodeUrl,
  parseMissingEnvironmentVariables,
} from './missingEnvironmentVariables';

describe('parseMissingEnvironmentVariables', () => {
  it('reads the names of the backend message', () => {
    expect(
      parseMissingEnvironmentVariables(
        'Missing environment variables in the portal pod: GITLAB_HOST, GITLAB_DISCOVERY_GROUP. Create them as ...',
      ),
    ).toEqual(['GITLAB_HOST', 'GITLAB_DISCOVERY_GROUP']);
  });

  it('gives undefined for any other message', () => {
    expect(parseMissingEnvironmentVariables('Invalid YAML at line 3')).toBe(
      undefined,
    );
    expect(parseMissingEnvironmentVariables(null)).toBe(undefined);
  });
});

describe('getSourceCodeUrl', () => {
  it('prefers the Source Code link of the plugin', () => {
    expect(
      getSourceCodeUrl(
        {
          metadata: {
            links: [
              { title: 'Homepage', url: 'https://example.com' },
              { title: 'Source Code', url: 'https://github.com/a/b' },
            ],
          },
        },
        { metadata: { links: [{ title: 'Source Code', url: 'https://c' }] } },
      ),
    ).toBe('https://github.com/a/b');
  });

  it('falls back to a package link and then to the source-location annotation', () => {
    expect(
      getSourceCodeUrl(
        { metadata: {} },
        { metadata: { links: [{ title: 'Source Code', url: 'https://c' }] } },
      ),
    ).toBe('https://c');
    expect(
      getSourceCodeUrl({
        metadata: {
          annotations: { 'backstage.io/source-location': 'url:https://d' },
        },
      }),
    ).toBe('https://d');
    expect(getSourceCodeUrl(undefined)).toBe(undefined);
  });
});
