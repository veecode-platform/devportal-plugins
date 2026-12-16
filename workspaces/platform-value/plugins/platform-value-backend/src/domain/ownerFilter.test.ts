import {
  quotesExcludedOwners,
  usesExcludedOwners,
  withExcludedOwners,
} from './ownerFilter';

const QUERY =
  'sum(kube_namespace_labels{label_platform_vtgdev_net_owner!~"$excludedOwners"})';

describe('withExcludedOwners', () => {
  it('writes the names of the excluded users as one case-insensitive alternation, sorted and without repeats', () => {
    expect(
      withExcludedOwners(
        QUERY,
        new Set([
          'user:default/f_heber',
          'user:default/aiello',
          'user:other/aiello',
        ]),
      ),
    ).toBe(
      'sum(kube_namespace_labels{label_platform_vtgdev_net_owner!~"(?i)aiello|f_heber"})',
    );
  });

  it('replaces every use in the query', () => {
    const query = `count(a{owner!~"$excludedOwners"}) - count(b{owner!~"$excludedOwners"})`;

    expect(withExcludedOwners(query, new Set(['user:default/ana']))).toBe(
      'count(a{owner!~"(?i)ana"}) - count(b{owner!~"(?i)ana"})',
    );
  });

  it('escapes regex characters in a name for the regex and then for the quoted string', () => {
    expect(
      withExcludedOwners(
        'x{o!~"$excludedOwners"}',
        new Set(['user:default/j.doe']),
      ),
    ).toBe('x{o!~"(?i)j\\\\.doe"}');
  });

  it('keeps a dollar sequence in a name as written', () => {
    expect(
      withExcludedOwners(
        'x{o!~"$excludedOwners"}',
        new Set(['user:default/a$&b']),
      ),
    ).toBe('x{o!~"(?i)a\\\\$&b"}');
  });

  it('refuses an empty set instead of writing a filter that excludes no one', () => {
    expect(() => withExcludedOwners(QUERY, new Set())).toThrow(
      'no excluded users to replace $excludedOwners with',
    );
  });
});

describe('the placeholder in a configured query', () => {
  it('is found only when the query uses it', () => {
    expect(usesExcludedOwners(QUERY)).toBe(true);
    expect(usesExcludedOwners('sum(up)')).toBe(false);
  });

  it('must be a whole quoted value', () => {
    expect(quotesExcludedOwners(QUERY)).toBe(true);
    expect(quotesExcludedOwners('sum(up)')).toBe(true);
    expect(quotesExcludedOwners('x{o!~"$excludedOwners|ana"}')).toBe(false);
    expect(quotesExcludedOwners('x{o!~$excludedOwners}')).toBe(false);
  });
});
