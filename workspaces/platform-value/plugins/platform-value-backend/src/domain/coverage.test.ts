import { Period } from '@veecode-platform/backstage-plugin-platform-value-common';
import {
  addCoverage,
  CoverageInterval,
  daysCoveredBy,
  latestInterval,
} from './coverage';

const UTC = 'UTC';
const NOW = new Date('2026-12-15T12:00:00Z');

describe('addCoverage', () => {
  it.each<[string, CoverageInterval[], CoverageInterval, CoverageInterval[]]>([
    [
      'merges the new interval with a stored one that starts on or before the day that one ran',
      [{ from: '2026-12-13', through: '2026-12-14T10:00:00Z' }],
      { from: '2026-12-14', through: '2026-12-15T10:00:00Z' },
      [{ from: '2026-12-13', through: '2026-12-15T10:00:00Z' }],
    ],
    [
      'keeps a gap apart when the new interval starts after the day the stored one ran',
      [{ from: '2026-12-10', through: '2026-12-12T10:00:00Z' }],
      { from: '2026-12-14', through: '2026-12-14T10:00:00Z' },
      [
        { from: '2026-12-10', through: '2026-12-12T10:00:00Z' },
        { from: '2026-12-14', through: '2026-12-14T10:00:00Z' },
      ],
    ],
    [
      'drops a stored interval that holds no whole day',
      [{ from: '2026-12-14', through: '2026-12-14T10:00:00Z' }],
      { from: '2026-12-15', through: '2026-12-15T10:00:00Z' },
      [{ from: '2026-12-15', through: '2026-12-15T10:00:00Z' }],
    ],
  ])('%s', (_, stored, collected, expected) => {
    expect(addCoverage(stored, collected, UTC)).toEqual(expected);
  });

  it('reads the day a stored instant ran in the configured time zone', () => {
    const stored: CoverageInterval[] = [
      { from: '2026-12-13', through: '2026-12-15T02:00:00Z' },
    ];
    const collected = { from: '2026-12-15', through: '2026-12-15T12:00:00Z' };

    // 02:00 UTC on the 15th is still the 14th in Sao Paulo, so the 15th starts
    // after the day the stored collection ran, and the intervals stay apart.
    expect(addCoverage(stored, collected, 'America/Sao_Paulo')).toEqual([
      { from: '2026-12-13', through: '2026-12-15T02:00:00Z' },
      { from: '2026-12-15', through: '2026-12-15T12:00:00Z' },
    ]);
    // In UTC the stored collection ran on the 15th, so the two merge.
    expect(addCoverage(stored, collected, UTC)).toEqual([
      { from: '2026-12-13', through: '2026-12-15T12:00:00Z' },
    ]);
  });
});

describe('latestInterval', () => {
  it('picks the interval whose collection ran last', () => {
    expect(
      latestInterval([
        { from: '2026-12-10', through: '2026-12-12T10:00:00Z' },
        { from: '2026-12-14', through: '2026-12-14T10:00:00Z' },
      ]),
    ).toEqual({ from: '2026-12-14', through: '2026-12-14T10:00:00Z' });
    expect(latestInterval([])).toBeUndefined();
  });
});

describe('daysCoveredBy', () => {
  const period: Period = { from: '2026-12-13', to: '2026-12-15' };

  it.each<[string, CoverageInterval[], Period, string[]]>([
    [
      'covers a past day once a collection ran after the day ended, and today as a running count',
      [{ from: '2026-12-13', through: '2026-12-15T10:00:00Z' }],
      period,
      ['2026-12-13', '2026-12-14', '2026-12-15'],
    ],
    [
      'does not cover a day that was still running at the last collection',
      [{ from: '2026-12-13', through: '2026-12-14T10:00:00Z' }],
      period,
      ['2026-12-13'],
    ],
    [
      'does not cover today when the latest collection ran on an earlier day',
      [{ from: '2026-12-13', through: '2026-12-14T23:00:00Z' }],
      { from: '2026-12-14', to: '2026-12-15' },
      [],
    ],
    [
      'covers the days of a stored interval that a later gap separates from the latest one',
      [
        { from: '2026-12-01', through: '2026-12-03T10:00:00Z' },
        { from: '2026-12-15', through: '2026-12-15T09:00:00Z' },
      ],
      { from: '2026-12-01', to: '2026-12-15' },
      ['2026-12-01', '2026-12-02', '2026-12-15'],
    ],
  ])('%s', (_, intervals, window, expected) => {
    expect(daysCoveredBy(intervals, window, NOW, UTC)).toEqual(expected);
  });
});
