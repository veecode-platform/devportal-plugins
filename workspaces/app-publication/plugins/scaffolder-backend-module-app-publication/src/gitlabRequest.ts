import { ServiceUnavailableError } from '@backstage/errors';
import type { z } from 'zod/v3';
import { type FetchFunction, MSG_UNAVAILABLE } from './gitlab';

const REQUEST_TIMEOUT_MILLISECONDS = 30000;

/**
 * One request to GitLab with the portal's token, for the template actions. A
 * network failure or a 5xx answer is unavailable; every other status is the
 * caller's to read. No GitLab text reaches the caller from here.
 */
export async function sendToGitlab(
  fetch: FetchFunction,
  token: string,
  method: 'GET' | 'POST' | 'PUT',
  url: string,
  body?: Record<string, string | number | boolean>,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers:
        body === undefined
          ? { 'PRIVATE-TOKEN': token }
          : { 'PRIVATE-TOKEN': token, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MILLISECONDS),
    });
  } catch {
    throw new ServiceUnavailableError(MSG_UNAVAILABLE);
  }
  if (response.status >= 500) {
    await discard(response);
    throw new ServiceUnavailableError(MSG_UNAVAILABLE);
  }
  return response;
}

/** The body of a 2xx answer that fits the schema; anything else is unavailable. */
export async function readOk<T>(
  response: Response,
  schema: z.ZodType<T>,
): Promise<T> {
  if (!response.ok) {
    await discard(response);
    throw new ServiceUnavailableError(MSG_UNAVAILABLE);
  }
  const body = await readBody(response, schema);
  if (body === undefined) {
    throw new ServiceUnavailableError(MSG_UNAVAILABLE);
  }
  return body;
}

/** The body when it is JSON that fits the schema, else undefined. */
export async function readBody<T>(
  response: Response,
  schema: z.ZodType<T>,
): Promise<T | undefined> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return undefined;
  }
  const parsed = schema.safeParse(body);
  return parsed.success ? parsed.data : undefined;
}

export async function discard(response: Response): Promise<void> {
  await response.body?.cancel().catch(() => undefined);
}
