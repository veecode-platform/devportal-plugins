import { FC } from 'react';
import { formatUsd } from '../../api/CostPerAppClient';
import { CostValue, TABULAR_NUMS } from '../costShared';

// A negative figure keeps its sign in front of the dollar sign. A missing
// figure is still the shared explained dash, never a zero.
export function formatSignedUsd(value: number): string {
  return value < 0 ? `-${formatUsd(-value)}` : formatUsd(value);
}

export const AmountText: FC<{ value: number | null; bold?: boolean }> = ({
  value,
  bold,
}) => {
  if (value === null || value >= 0) {
    return <CostValue value={value} bold={bold} />;
  }
  return (
    <span style={{ ...TABULAR_NUMS, fontWeight: bold ? 700 : undefined }}>
      {formatSignedUsd(value)}
    </span>
  );
};

export function formatShare(share: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 1,
  }).format(share);
}
