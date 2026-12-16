const MEBIBYTE = 1024 ** 2;
const GIBIBYTE = 1024 ** 3;

export function formatSessions(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: 2,
  }).format(value);
}

// Sizes are binary multiples, so the labels are MiB and GiB. The threshold is
// checked on the rounded MiB, so 1023.6 MiB shows as 1.0 GiB, not 1024 MiB.
export function formatSize(bytes: number, locale: string): string {
  const mebibytes = Math.round(bytes / MEBIBYTE);
  if (mebibytes < GIBIBYTE / MEBIBYTE) {
    const figure = new Intl.NumberFormat(locale, {
      maximumFractionDigits: 0,
    }).format(mebibytes);
    return `${figure} MiB`;
  }
  const gibibytes = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(bytes / GIBIBYTE);
  return `${gibibytes} GiB`;
}
