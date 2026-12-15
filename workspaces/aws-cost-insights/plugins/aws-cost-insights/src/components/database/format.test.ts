import { formatSessions, formatSize } from './format';

const MIB = 1024 ** 2;
const GIB = 1024 ** 3;

it('writes sessions and sizes with the reader decimal mark, never a 1024 MiB', () => {
  expect(formatSessions(0.12, 'pt-BR')).toBe('0,12');
  expect(formatSize(0.4 * GIB, 'en-US')).toBe('410 MiB');
  expect(formatSize(2.1 * GIB, 'pt-BR')).toBe('2,1 GiB');
  expect(formatSize(1023.6 * MIB, 'en-US')).toBe('1.0 GiB');
});
