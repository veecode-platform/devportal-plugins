import { databaseMessages } from './database';
import { databasePtMessages } from './database.pt';

// The Portuguese file is flat, as the translation resource expects; the English
// file is nested, so its leaves are flattened to the same dotted keys.
function flatten(value: object, prefix = ''): Record<string, string> {
  return Object.entries(value).reduce<Record<string, string>>(
    (acc, [key, child]) => {
      const path = prefix ? `${prefix}.${key}` : key;
      if (typeof child === 'string') {
        acc[path] = child;
      } else {
        Object.assign(acc, flatten(child, path));
      }
      return acc;
    },
    {},
  );
}

const placeholdersOf = (text: string) =>
  (text.match(/{{\s*\w+\s*}}/g) ?? []).map(match => match.replace(/\s/g, ''));

describe('database messages in both languages', () => {
  const english = flatten(databaseMessages);
  const portuguese: Record<string, string> = databasePtMessages;

  it('has a Portuguese text for every English message, and no extra one', () => {
    expect(Object.keys(portuguese).sort()).toEqual(Object.keys(english).sort());
  });

  it('keeps the same placeholders in both languages', () => {
    for (const key of Object.keys(english)) {
      expect(placeholdersOf(portuguese[key])).toEqual(
        placeholdersOf(english[key]),
      );
    }
  });
});
