import type { PermissionApi } from '@backstage/plugin-permission-react';
import type { PlatformValueApi } from '../../api';
import { templateRunsSeries, timeSavedDetail, valueSummary } from './fixtures';

export function mockPlatformValueApi(
  overrides: Partial<PlatformValueApi> = {},
): PlatformValueApi {
  return {
    getSummary: jest.fn().mockResolvedValue(valueSummary()),
    getSeries: jest.fn().mockResolvedValue(
      templateRunsSeries([
        { day: '2026-12-14', reading: { status: 'ok', value: 4 } },
        { day: '2026-12-15', reading: { status: 'ok', value: 2 } },
      ]),
    ),
    getTimeSaved: jest.fn().mockResolvedValue(timeSavedDetail()),
    collectNow: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

/** A failed response, with the JSON error envelope the Backstage backend sends. */
export function errorResponse(
  status: number,
  statusText: string,
  message: string,
): Response {
  const body = JSON.stringify({
    error: { name: 'Error', message },
    response: { statusCode: status },
  });
  return {
    ok: false,
    status,
    statusText,
    url: 'http://localhost:7007/api/platform-value/collect',
    headers: {
      get: (name: string) =>
        name.toLowerCase() === 'content-type' ? 'application/json' : null,
    },
    text: async () => body,
  } as unknown as Response;
}

// This package does not declare permission-common, so AuthorizeResult.DENY is
// written as its string value.
export function denyingPermissions(): PermissionApi {
  return {
    authorize: async () => ({ result: 'DENY' }),
  } as unknown as PermissionApi;
}
