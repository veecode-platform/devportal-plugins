const MULTIPLIERS = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];

export interface AxisScale {
  max: number;
  ticks: number[];
}

export interface AxisOptions {
  integer?: boolean;
}

function clean(value: number): number {
  return Number(value.toPrecision(12));
}

function largestStepAtOrBelow(
  limit: number,
  integer: boolean,
): number | undefined {
  const decade = Math.floor(Math.log10(limit));
  let best: number | undefined;
  for (const exponent of [decade - 1, decade]) {
    for (const multiplier of MULTIPLIERS) {
      const step = clean(multiplier * 10 ** exponent);
      const usable = step <= limit && (!integer || Number.isInteger(step));
      if (usable && (best === undefined || step > best)) {
        best = step;
      }
    }
  }
  return best;
}

export function niceScale(
  dataMax: number,
  options: AxisOptions = {},
): AxisScale {
  const integer = options.integer === true;
  const top = dataMax > 0 ? dataMax : 1;
  const step = largestStepAtOrBelow(top / 2, integer) ?? 1;
  const count = Math.max(2, Math.ceil(top / step));
  return {
    max: clean(count * step),
    ticks: Array.from({ length: count + 1 }, (_, index) => clean(index * step)),
  };
}
