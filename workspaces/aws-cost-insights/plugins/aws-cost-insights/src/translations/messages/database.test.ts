import { databaseMessages } from './database';
import { databasePtMessages } from './database.pt';

// The Portuguese file is flat; the English one is nested, so flatten it to dotted keys.
const flatten = (value: object, prefix = ''): Record<string, string> =>
  Object.entries(value).reduce<Record<string, string>>((acc, [key, child]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return typeof child === 'string'
      ? { ...acc, [path]: child }
      : { ...acc, ...flatten(child, path) };
  }, {});
const placeholders = (text: string) => text.match(/{{\s*\w+\s*}}/g) ?? [];

it('has a Portuguese text for every English message, with the same placeholders', () => {
  const english = flatten(databaseMessages);
  const portuguese: Record<string, string> = databasePtMessages;

  expect(Object.keys(portuguese).sort()).toEqual(Object.keys(english).sort());
  for (const key of Object.keys(english)) {
    expect(placeholders(portuguese[key])).toEqual(placeholders(english[key]));
  }
});
