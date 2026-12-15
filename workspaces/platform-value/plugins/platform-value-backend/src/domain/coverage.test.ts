import {
  addCoverage,
  CoverageInterval,
  daysCoveredBy,
  latestInterval,
} from './coverage';

const UTC = 'UTC';
const NOW = new Date('2026-12-15T12:00:00Z');

describe('addCoverage', () => {
  it('merges the new interval with a stored one that starts on or before the day that one ran', () => {
    const stored: CoverageInterval[] = [
      { from: '2026-12-13', through: '2026-12-14T10:00:00Z' },
    ];

    expect(
      addCoverage(
        stored,
        { from: '2026-12-14', through: '2026-12-15T10:00:00Z' },
        UTC,
      ),
    ).toEqual([{ from: '2026-12-13', through: '2026-12-15T10:00:00Z' }]);
  });

  it('keeps a gap apart when the new interval starts after the day the stored one ran', () => {
    const stored: CoverageInterval[] = [
      { from: '2026-12-10', through: '2026-12-12T10:00:00Z' },
    ];

    expect(
      addCoverage(
        stored,
        { from: '2026-12-14', through: '2026-12-14T10:00:00Z' },
        UTC,
      ),
    ).toEqual([
      { from: '2026-12-10', through: '2026-12-12T10:00:00Z' },
      { from: '2026-12-14', through: '2026-12-14T10:00:00Z' },
    ]);
  });

  it('drops a stored interval that holds no whole day', () => {
    const stored: CoverageInterval[] = [
      { from: '2026-12-14', through: '2026-12-14T10:00:00Z' },
    ];

    expect(
      addCoverage(
        stored,
        { from: '2026-12-15', through: '2026-12-15T10:00:00Z' },
        UTC,
      ),
    ).toEqual([{ from: '2026-12-15', through: '2026-12-15T10:00:00Z' }]);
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
  const period = { from: '2026-12-13', to: '2026-12-15' };

  it('covers a past day once a collection ran after the day ended, and today as a running count', () => {
    const covered = daysCoveredBy(
      [{ from: '2026-12-13', through: '2026-12-15T10:00:00Z' }],
      period,
      NOW,
      UTC,
    );

    expect(covered).toEqual(['2026-12-13', '2026-12-14', '2026-12-15']);
  });

  it('does not cover a day that was still running at the last collection', () => {
    const covered = daysCoveredBy(
      [{ from: '2026-12-13', through: '2026-12-14T10:00:00Z' }],
      period,
      NOW,
      UTC,
    );

    expect(covered).toEqual(['2026-12-13']);
  });

  it('does not cover today when the latest collection ran on an earlier day', () => {
    const covered = daysCoveredBy(
      [{ from: '2026-12-13', through: '2026-12-14T23:00:00Z' }],
      { from: '2026-12-14', to: '2026-12-15' },
      NOW,
      UTC,
    );

    expect(covered).toEqual([]);
  });

  it('covers the days of a stored interval that a later gap separates from the latest one', () => {
    const covered = daysCoveredBy(
      [
        { from: '2026-12-01', through: '2026-12-03T10:00:00Z' },
        { from: '2026-12-15', through: '2026-12-15T09:00:00Z' },
      ],
      { from: '2026-12-01', to: '2026-12-15' },
      NOW,
      UTC,
    );

    expect(covered).toEqual(['2026-12-01', '2026-12-02', '2026-12-15']);
  });
});
