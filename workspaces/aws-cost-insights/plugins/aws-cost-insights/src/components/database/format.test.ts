import { formatSessions, formatSize } from './format';

const MEBIBYTE = 1024 ** 2;
const GIBIBYTE = 1024 ** 3;

describe('database figures', () => {
  it('writes average sessions with two decimals and a decimal comma in Portuguese', () => {
    expect(formatSessions(0.12, 'en-US')).toBe('0.12');
    expect(formatSessions(0.12, 'pt-BR')).toBe('0,12');
  });

  it('does not write a small average as zero', () => {
    expect(formatSessions(0.0004, 'en-US')).toBe('<0.01');
    expect(formatSessions(0, 'en-US')).toBe('0');
  });

  it('writes a size below one gibibyte in whole mebibytes, so a small database is not zero', () => {
    expect(formatSize(30 * MEBIBYTE, 'en-US')).toBe('30 MiB');
    expect(formatSize(0.4 * GIBIBYTE, 'en-US')).toBe('410 MiB');
    expect(formatSize(0, 'en-US')).toBe('0 MiB');
  });

  it('writes a size from one gibibyte with one decimal, with a decimal comma in Portuguese', () => {
    expect(formatSize(2.1 * GIBIBYTE, 'en-US')).toBe('2.1 GiB');
    expect(formatSize(2.1 * GIBIBYTE, 'pt-BR')).toBe('2,1 GiB');
    expect(formatSize(2 * GIBIBYTE, 'en-US')).toBe('2.0 GiB');
  });

  it('moves to gibibytes once the rounded mebibytes reach 1024, so it never reads 1024 MiB', () => {
    expect(formatSize(1023.6 * MEBIBYTE, 'en-US')).toBe('1.0 GiB');
  });
});
