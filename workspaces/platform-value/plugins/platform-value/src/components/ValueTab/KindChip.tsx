import { Chip } from '@material-ui/core';
import type { MeasureKind } from '@veecode-platform/backstage-plugin-platform-value-common';
import { KIND_CHIPS } from './labels';

export const KindChip = ({ kind }: { kind: MeasureKind }) => {
  const chip = KIND_CHIPS[kind];
  return (
    <Chip
      size="small"
      label={chip.label}
      color={chip.color}
      variant={chip.variant}
    />
  );
};
