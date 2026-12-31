import * as S from './sentences';

const LINK = 'https://gitlab.example.com/example-org/example-app/-/jobs/1';
const DIRECT: S.Route = { kind: 'direct_push', defaultBranch: 'main' };

const ROUTES: readonly (readonly [string, S.Route])[] = [
  ['a merge request', S.VIA_MERGE_REQUEST],
  ['a direct push', DIRECT],
];

describe.each(ROUTES)(
  'what an app or a portal may not have, on %s',
  (_, route) => {
    it.each([
      ['a refused config', S.VALIDATE_FAILED('back', 'dev', route)],
      ['a failed lint or build job', S.LINT_OR_BUILD('lint-check', route)],
      ['a failed scan', S.SCAN_FAILED('secret-scan', LINK)],
    ])('%s names the root CLAUDE.md only if the app has one', (_name, text) => {
      expect(text).toMatch(/app's root `CLAUDE\.md`[^.;]* if the app has one/);
    });

    it.each([
      ['an install that failed', S.INSTALL_FAILED('back', route)],
      [
        'a path that did not answer',
        S.PATH_FAILED('back', '/ready', '500', '3', route),
      ],
    ])('%s names the local flow only if the app has one', (_name, text) => {
      expect(text).toContain("the app's local flow, if the app has one,");
    });

    it('an install that failed names list-app-secrets only if the portal has it', () => {
      expect(S.INSTALL_FAILED('back', route)).toContain(
        '`list-app-secrets`, if the portal offers that tool,',
      );
    });

    it('a refused config states no rule about how a setting value is written', () => {
      const text = S.VALIDATE_FAILED('back', 'dev', route);

      expect(text).toContain('`back/config/dev.yaml`');
      expect(text).not.toContain('quoted');
    });
  },
);
