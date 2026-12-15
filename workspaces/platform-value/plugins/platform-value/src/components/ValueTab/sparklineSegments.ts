import type { Bucket } from '@veecode-platform/backstage-plugin-platform-value-common';

export interface SparkSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  dashed: boolean;
}

const PADDING = 3;

export function sparklineSegments(
  buckets: readonly Bucket[],
  width: number,
  height: number,
): SparkSegment[] {
  const values = buckets.map(bucket =>
    bucket.reading.status === 'ok' ? bucket.reading.value : undefined,
  );
  const present = values.filter(
    (value): value is number => value !== undefined,
  );
  if (present.length === 0) {
    return [];
  }
  const low = Math.min(...present);
  const high = Math.max(...present);
  const xAt = (index: number) =>
    buckets.length === 1 ? width / 2 : (index / (buckets.length - 1)) * width;
  const yAt = (value: number) =>
    high === low
      ? height / 2
      : PADDING + (1 - (value - low) / (high - low)) * (height - 2 * PADDING);

  const segments: SparkSegment[] = [];
  for (let index = 0; index < buckets.length - 1; index += 1) {
    const from = values[index];
    const to = values[index + 1];
    if (from === undefined || to === undefined) {
      continue;
    }
    segments.push({
      x1: xAt(index),
      y1: yAt(from),
      x2: xAt(index + 1),
      y2: yAt(to),
      dashed:
        buckets[index].state === 'partial' ||
        buckets[index + 1].state === 'partial',
    });
  }
  return segments;
}
