import { isDeepStrictEqual } from 'util';
import type {
  PluginFieldsResponse,
  SchemaField,
} from '@veecode-platform/backstage-plugin-kong-service-manager-common';
import type { KongPluginAdapter } from './types';

type FieldDefinition = SchemaField[string] & {
  /** Deprecated names of other fields: Kong returns the same value under both. */
  shorthand_fields?: SchemaField[];
};

function definitionsOf(fields: SchemaField[] | undefined): Map<string, FieldDefinition> {
  // Kong can encode an empty list as `{}`.
  return new Map(Array.isArray(fields) ? fields.flatMap(field => Object.entries(field)) : []);
}

function nonDefaultFields(
  config: Record<string, unknown>,
  definition: FieldDefinition | undefined,
  prefix = '',
): string[] {
  const fields = definitionsOf(definition?.fields);
  const aliases = definitionsOf(definition?.shorthand_fields);
  return Object.entries(config).flatMap(([name, value]) => {
    if (value === null || value === undefined || aliases.has(name)) return [];
    const field = fields.get(name);
    if (field?.type === 'record' && typeof value === 'object') {
      return nonDefaultFields(value as Record<string, unknown>, field, `${prefix}${name}.`);
    }
    return isDeepStrictEqual(value, field?.default) ? [] : [`${prefix}${name}`];
  });
}

/**
 * The fields of a live config that the generated chart would lose. The Admin
 * API returns every field, so a null or a default of the plugin schema loses
 * nothing: Kong fills it in again for the plugin of the chart. A field that
 * the template sets is compared with the template instead.
 */
export function uncarriedFields(
  adapter: KongPluginAdapter,
  liveConfig: Record<string, unknown>,
  schema: PluginFieldsResponse,
): string[] {
  const carried = adapter.fromRendered({ config: liveConfig });
  const fixed = adapter.fixedConfig ?? {};
  const definition = definitionsOf(schema.fields).get('config');
  return Object.entries(liveConfig).flatMap(([name, value]) => {
    if (name in carried || value === null) return [];
    if (name in fixed) return isDeepStrictEqual(value, fixed[name]) ? [] : [name];
    return nonDefaultFields({ [name]: value }, definition);
  });
}
