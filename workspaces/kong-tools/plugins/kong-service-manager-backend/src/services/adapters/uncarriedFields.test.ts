import type { PluginFieldsResponse } from '@veecode-platform/backstage-plugin-kong-service-manager-common';
import { rateLimitingDefaults, rateLimitingSchema } from '../__fixtures__/rateLimitingSchema';
import { correlationIdAdapter } from './correlationId';
import { rateLimitingAdapter } from './rateLimiting';
import { uncarriedFields } from './uncarriedFields';

const configSchema = (fields: object[]) =>
  ({ fields: [{ config: { type: 'record', fields } }] }) as PluginFieldsResponse;

describe('uncarriedFields', () => {
  it('names nothing when every other field is null or has its default', () => {
    expect(uncarriedFields(rateLimitingAdapter, rateLimitingDefaults, rateLimitingSchema)).toEqual([]);
  });

  it('accepts null in a field that has a default', () => {
    const config = { ...rateLimitingDefaults, error_code: null, redis: null };
    expect(uncarriedFields(rateLimitingAdapter, config, rateLimitingSchema)).toEqual([]);
  });

  it('names each field the chart would lose, inside records too', () => {
    const config = {
      ...rateLimitingDefaults,
      hour: 1000,
      limit_by: 'header',
      policy: 'redis',
      fault_tolerant: false,
      redis: { ...rateLimitingDefaults.redis, host: 'redis.example.org' },
      redis_host: 'redis.example.org',
    };
    expect(uncarriedFields(rateLimitingAdapter, config, rateLimitingSchema)).toEqual([
      'hour',
      'limit_by',
      'policy',
      'fault_tolerant',
      'redis.host',
    ]);
  });

  it('compares a field the template sets with the template, not with the default of the gateway', () => {
    const schema = configSchema([{ minute: { type: 'number' } }, { policy: { type: 'string', default: 'cluster' } }]);
    expect(uncarriedFields(rateLimitingAdapter, { minute: 60, policy: 'cluster' }, schema)).toEqual(['policy']);
    expect(uncarriedFields(rateLimitingAdapter, { minute: 60, policy: 'local' }, schema)).toEqual([]);
  });

  it('names a field with a value that the schema does not describe', () => {
    const config = { ...rateLimitingDefaults, window_type: 'sliding' };
    expect(uncarriedFields(rateLimitingAdapter, config, rateLimitingSchema)).toEqual(['window_type']);
  });

  it('applies to correlation-id, whose adapter carries every field Kong has today', () => {
    const schema = configSchema([
      { header_name: { type: 'string', default: 'Kong-Request-ID' } },
      { generator: { type: 'string', default: 'uuid#counter' } },
      { echo_downstream: { type: 'boolean', default: false } },
    ]);
    const config = { header_name: 'X-Request-Id', generator: 'uuid', echo_downstream: true };
    expect(uncarriedFields(correlationIdAdapter, config, schema)).toEqual([]);
    expect(uncarriedFields(correlationIdAdapter, { ...config, prefix: 'example' }, schema)).toEqual(['prefix']);
  });
});
