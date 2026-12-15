import { Duration } from 'luxon';
import { SourceState } from '@veecode-platform/backstage-plugin-platform-value-common';
import { collectionState, sourceState, staleAfterMs } from './sourceState';

const NOW = new Date('2026-12-15T12:00:00Z');
const HOUR = 60 * 60 * 1000;

describe('sourceState', () => {
  const sinceHours = (hours: number) =>
    new Date(NOW.getTime() - hours * HOUR).toISOString();

  it.each<[string, Parameters<typeof sourceState>[0], SourceState]>([
    [
      'is not configured even when it has errors or successes',
      { configured: false, lastError: 'timeout', lastSuccessAt: sinceHours(1) },
      'not-configured',
    ],
    [
      'is failing when the last collection failed, even after a success',
      { configured: true, lastError: 'timeout', lastSuccessAt: sinceHours(1) },
      'failing',
    ],
    [
      'has never been collected when no collection has succeeded',
      { configured: true },
      'never-collected',
    ],
    [
      'is stale when the last success is older than the threshold',
      { configured: true, lastSuccessAt: sinceHours(2) },
      'stale',
    ],
    [
      'is up to date when the last success is exactly at the threshold',
      { configured: true, lastSuccessAt: sinceHours(1) },
      'up-to-date',
    ],
    [
      'is up to date when the last success is recent',
      { configured: true, lastSuccessAt: sinceHours(0.5) },
      'up-to-date',
    ],
  ])('%s', (_, status, expected) => {
    expect(sourceState(status, NOW, HOUR)).toBe(expected);
  });
});

describe('collectionState', () => {
  it.each<[string, SourceState[], ReturnType<typeof collectionState>]>([
    [
      'reports the worst configured state',
      ['up-to-date', 'failing', 'stale'],
      'failing',
    ],
    [
      'ranks stale above never-collected',
      ['never-collected', 'stale'],
      'stale',
    ],
    [
      'ranks never-collected above up-to-date',
      ['up-to-date', 'never-collected'],
      'never-collected',
    ],
    [
      'ignores sources that are not configured',
      ['not-configured', 'up-to-date'],
      'up-to-date',
    ],
    [
      'reads never-collected when no source is configured',
      ['not-configured'],
      'never-collected',
    ],
    ['reads never-collected for an empty list', [], 'never-collected'],
  ])('%s', (_, states, expected) => {
    expect(collectionState(states)).toBe(expected);
  });
});

describe('staleAfterMs', () => {
  it('is twice a human-friendly interval', () => {
    expect(staleAfterMs({ hours: 1 })).toBe(2 * HOUR);
  });

  it('is twice a luxon duration', () => {
    expect(staleAfterMs(Duration.fromObject({ hours: 1 }))).toBe(2 * HOUR);
  });

  it('allows 36 hours for a cron schedule', () => {
    expect(staleAfterMs({ cron: '0 * * * *' })).toBe(36 * HOUR);
  });

  it('allows 36 hours for a manual trigger', () => {
    expect(staleAfterMs({ trigger: 'manual' })).toBe(36 * HOUR);
  });
});
