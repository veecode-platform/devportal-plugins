import { isDeepStrictEqual } from 'util';
import type { JsonObject, JsonValue } from '@backstage/types';

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * An example configuration without the keys that another configuration already
 * sets to a different value. The plugin installer stops the portal from starting
 * when two plugins set one key differently, and the value in use is the one that
 * the user chose. Undefined when nothing is left.
 */
export function withoutKeysAlreadySet(
  example: JsonObject,
  configs: JsonObject[],
): JsonObject | undefined {
  const kept: JsonObject = {};
  for (const [key, value] of Object.entries(example)) {
    const current = configs
      .map(config => config[key])
      .filter((other): other is JsonValue => other !== undefined);
    if (isObject(value) && current.every(isObject)) {
      const rest = withoutKeysAlreadySet(value, current as JsonObject[]);
      if (rest) kept[key] = rest;
    } else if (current.every(other => isDeepStrictEqual(other, value))) {
      kept[key] = value;
    }
  }
  return Object.keys(kept).length > 0 || Object.keys(example).length === 0
    ? kept
    : undefined;
}
