import type {
  Bucket,
  BucketState,
  MeasureReading,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { sparklineSegments } from './sparklineSegments';

const WIDTH = 240;
const HEIGHT = 36;

function bucket(
  reading: MeasureReading,
  state: BucketState = 'complete',
): Bucket {
  return {
    from: '2026-11-16',
    to: '2026-11-22',
    reading,
    collectedDays: state === 'not-collected' ? 0 : 7,
    days: 7,
    state,
    clipped: false,
    inProgress: false,
  };
}

const value = (amount: number, state?: BucketState) =>
  bucket({ status: 'ok', value: amount }, state);

const notCollected = bucket(
  { status: 'no-data', reason: 'not-collected' },
  'not-collected',
);

describe('sparklineSegments', () => {
  it('connects consecutive buckets that hold a value, scaled to the height', () => {
    const segments = sparklineSegments(
      [value(10), value(20), value(15)],
      WIDTH,
      HEIGHT,
    );

    expect(segments).toEqual([
      { x1: 0, y1: 33, x2: 120, y2: 3, dashed: false },
      { x1: 120, y1: 3, x2: 240, y2: 18, dashed: false },
    ]);
  });

  it('breaks the line at a bucket that was not collected instead of dropping it to zero', () => {
    const segments = sparklineSegments(
      [value(10), value(20), notCollected, value(15), value(12)],
      WIDTH,
      HEIGHT,
    );

    expect(segments.map(({ x1, x2 }) => [x1, x2])).toEqual([
      [0, 60],
      [180, 240],
    ]);
  });

  it('dashes each segment that touches a partial bucket and leaves the others solid', () => {
    const segments = sparklineSegments(
      [
        value(10),
        value(20, 'partial'),
        value(15, 'complete'),
        value(12, 'complete'),
      ],
      WIDTH,
      HEIGHT,
    );

    expect(segments.map(segment => segment.dashed)).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('draws nothing when fewer than two neighbouring buckets hold a value', () => {
    expect(sparklineSegments([], WIDTH, HEIGHT)).toEqual([]);
    expect(sparklineSegments([value(5), notCollected], WIDTH, HEIGHT)).toEqual(
      [],
    );
  });
});
