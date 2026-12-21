import {
  findMissingEnvironmentVariables,
  MISSING_ENVIRONMENT_VARIABLES_PREFIX,
  missingEnvironmentVariablesMessage,
} from './environmentVariables';

const PKG = 'oci://quay.io/example/gitlab:1.0.0!example-gitlab';

const pluginYaml = (...configLines: string[]) =>
  [
    `- package: ${PKG}`,
    '  disabled: false',
    '  pluginConfig:',
    ...configLines.map(line => `    ${line}`),
    '',
  ].join('\n');

describe('findMissingEnvironmentVariables', () => {
  it('lists a variable the process does not have', () => {
    expect(
      findMissingEnvironmentVariables(pluginYaml('host: ${GITLAB_HOST}'), {}),
    ).toEqual(['GITLAB_HOST']);
  });

  it('passes when the variable is set, even to an empty value', () => {
    expect(
      findMissingEnvironmentVariables(
        pluginYaml('host: ${GITLAB_HOST}', 'group: ${GITLAB_GROUP}'),
        { GITLAB_HOST: 'gitlab.example.com', GITLAB_GROUP: '' },
      ),
    ).toEqual([]);
  });

  it('passes a value typed in the editor, without ${...}', () => {
    expect(
      findMissingEnvironmentVariables(
        pluginYaml('host: gitlab.example.com', 'token: abc123'),
        {},
      ),
    ).toEqual([]);
  });

  it('passes ${NAME:-fallback} without the variable, as the fallback is used', () => {
    expect(
      findMissingEnvironmentVariables(
        pluginYaml('host: ${GITLAB_HOST:-gitlab.com}'),
        {},
      ),
    ).toEqual([]);
  });

  it('lists ${NAME:-} when neither the variable nor the fallback has a value', () => {
    expect(
      findMissingEnvironmentVariables(pluginYaml('host: ${GITLAB_HOST:-}'), {
        GITLAB_HOST: '',
      }),
    ).toEqual(['GITLAB_HOST']);
  });

  it('ignores the escaped $${NAME}', () => {
    expect(
      findMissingEnvironmentVariables(pluginYaml('text: $${NOT_A_VAR}'), {}),
    ).toEqual([]);
  });

  it('lists each name once, in order, from values inside text and lists', () => {
    expect(
      findMissingEnvironmentVariables(
        pluginYaml(
          'url: https://${HOST}/api/${VERSION}',
          'hosts:',
          '  - ${HOST}',
          '  - ${OTHER}',
        ),
        {},
      ),
    ).toEqual(['HOST', 'VERSION', 'OTHER']);
  });

  it('skips map keys and comments', () => {
    expect(
      findMissingEnvironmentVariables(
        pluginYaml('${KEY}: value', '# ${IN_COMMENT}', 'plain: x'),
        {},
      ),
    ).toEqual([]);
  });

  it('skips entries with disabled: true', () => {
    const yaml = [
      `- package: ${PKG}`,
      '  disabled: true',
      '  pluginConfig:',
      '    host: ${GITLAB_HOST}',
      '',
    ].join('\n');
    expect(findMissingEnvironmentVariables(yaml, {})).toEqual([]);
  });

  it('reads a single package entry and the { plugins: [...] } form', () => {
    const entry = [
      `package: ${PKG}`,
      'pluginConfig:',
      '  host: ${GITLAB_HOST}',
    ].join('\n');
    expect(findMissingEnvironmentVariables(entry, {})).toEqual(['GITLAB_HOST']);
    const wrapped = `plugins:\n${pluginYaml('host: ${GITLAB_HOST}')
      .split('\n')
      .map(line => `  ${line}`)
      .join('\n')}`;
    expect(findMissingEnvironmentVariables(wrapped, {})).toEqual([
      'GITLAB_HOST',
    ]);
  });

  it('gives an empty list for invalid YAML, left to the format checks', () => {
    expect(
      findMissingEnvironmentVariables('- package: "x\n  a: ${A}', {}),
    ).toEqual([]);
  });

  it('reads process.env by default', () => {
    process.env.W3_TEST_SET = 'yes';
    delete process.env.W3_TEST_UNSET;
    expect(
      findMissingEnvironmentVariables(
        pluginYaml('a: ${W3_TEST_SET}', 'b: ${W3_TEST_UNSET}'),
      ),
    ).toEqual(['W3_TEST_UNSET']);
    delete process.env.W3_TEST_SET;
  });
});

describe('missingEnvironmentVariablesMessage', () => {
  it('names the variables after the fixed prefix and never a value', () => {
    const message = missingEnvironmentVariablesMessage(['A', 'B']);
    expect(
      message.startsWith(`${MISSING_ENVIRONMENT_VARIABLES_PREFIX}: A, B.`),
    ).toBe(true);
    expect(message).toMatch(/restart/);
    expect(message).toMatch(/plain text/);
  });
});
