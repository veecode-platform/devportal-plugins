import type { PluginFieldsResponse } from '@veecode-platform/backstage-plugin-kong-service-manager-common';

/** What Kong answers for `GET /schemas/plugins/rate-limiting`, without the fields outside `config` and the descriptions. */
export const rateLimitingSchema = {
  fields: [
    { protocols: { type: 'set', default: ['grpc', 'grpcs', 'http', 'https'], elements: { type: 'string' } } },
    {
      config: {
        type: 'record',
        required: true,
        fields: [
          { second: { type: 'number' } },
          { minute: { type: 'number' } },
          { hour: { type: 'number' } },
          { day: { type: 'number' } },
          { month: { type: 'number' } },
          { year: { type: 'number' } },
          { limit_by: { type: 'string', default: 'consumer' } },
          { header_name: { type: 'string' } },
          { path: { type: 'string' } },
          { policy: { type: 'string', default: 'local' } },
          { fault_tolerant: { type: 'boolean', required: true, default: true } },
          {
            redis: {
              type: 'record',
              required: true,
              fields: [
                { host: { type: 'string' } },
                { port: { type: 'integer', default: 6379 } },
                { timeout: { type: 'integer', default: 2000 } },
                { username: { type: 'string' } },
                { password: { type: 'string' } },
                { database: { type: 'integer', default: 0 } },
                { ssl: { type: 'boolean', default: false } },
                { ssl_verify: { type: 'boolean', default: false } },
                { server_name: { type: 'string' } },
              ],
            },
          },
          { hide_client_headers: { type: 'boolean', required: true, default: false } },
          { error_code: { type: 'number', default: 429 } },
          { error_message: { type: 'string', default: 'API rate limit exceeded' } },
          { sync_rate: { type: 'number', required: true, default: -1 } },
        ],
        shorthand_fields: [
          { redis_host: { type: 'string' } },
          { redis_port: { type: 'integer' } },
          { redis_timeout: { type: 'integer' } },
          { redis_database: { type: 'integer' } },
        ],
      },
    },
  ],
} as PluginFieldsResponse;

/** The config Kong returns for a plugin created with only `minute: 60`: every other field has its default or null. */
export const rateLimitingDefaults = {
  second: null,
  minute: 60,
  hour: null,
  day: null,
  month: null,
  year: null,
  limit_by: 'consumer',
  header_name: null,
  path: null,
  policy: 'local',
  fault_tolerant: true,
  redis: {
    host: null,
    port: 6379,
    timeout: 2000,
    username: null,
    password: null,
    database: 0,
    ssl: false,
    ssl_verify: false,
    server_name: null,
  },
  redis_host: null,
  redis_port: 6379,
  redis_timeout: 2000,
  redis_database: 0,
  hide_client_headers: false,
  error_code: 429,
  error_message: 'API rate limit exceeded',
  sync_rate: -1,
};
