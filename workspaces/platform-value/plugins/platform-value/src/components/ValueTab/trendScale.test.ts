import { niceScale } from './trendScale';

describe('niceScale', () => {
  it('rounds the top up to a step of 100 for 270', () => {
    expect(niceScale(270)).toEqual({ max: 300, ticks: [0, 100, 200, 300] });
  });

  it('uses half steps for a small maximum', () => {
    expect(niceScale(1)).toEqual({ max: 1, ticks: [0, 0.5, 1] });
  });

  it('draws the axis of an all-zero chart the same as a maximum of one', () => {
    expect(niceScale(0)).toEqual({ max: 1, ticks: [0, 0.5, 1] });
  });

  it('uses a step of 1.5 for 3.2, so the top is 4.5', () => {
    expect(niceScale(3.2)).toEqual({ max: 4.5, ticks: [0, 1.5, 3, 4.5] });
  });

  it('puts two steps of 500 under 1000', () => {
    expect(niceScale(1000)).toEqual({ max: 1000, ticks: [0, 500, 1000] });
  });

  it('keeps every value under the top and keeps three to five evenly spaced ticks', () => {
    for (const value of [0.04, 0.7, 2.2, 7, 45, 96, 999, 12345, 2500000]) {
      const { max, ticks } = niceScale(value);
      const step = ticks[1];

      expect(max).toBeGreaterThanOrEqual(value);
      expect(ticks[0]).toBe(0);
      expect(ticks[ticks.length - 1]).toBe(max);
      expect(ticks.length).toBeGreaterThanOrEqual(3);
      expect(ticks.length).toBeLessThanOrEqual(5);
      ticks.forEach((tick, index) => {
        expect(tick).toBeCloseTo(index * step, 9);
      });
    }
  });

  it('never gives a count axis a fractional tick', () => {
    for (let value = 1; value <= 60; value += 1) {
      const { ticks } = niceScale(value, { integer: true });

      ticks.forEach(tick => expect(Number.isInteger(tick)).toBe(true));
    }
  });

  it('gives a count axis of two people the ticks 0, 1 and 2', () => {
    expect(niceScale(2, { integer: true })).toEqual({
      max: 2,
      ticks: [0, 1, 2],
    });
  });

  it('gives a count axis under two the ticks 0, 1 and 2 instead of a half step', () => {
    expect(niceScale(1.5, { integer: true })).toEqual({
      max: 2,
      ticks: [0, 1, 2],
    });
  });

  it('steps a count axis by two for a maximum of five', () => {
    expect(niceScale(5, { integer: true })).toEqual({
      max: 6,
      ticks: [0, 2, 4, 6],
    });
  });
});
