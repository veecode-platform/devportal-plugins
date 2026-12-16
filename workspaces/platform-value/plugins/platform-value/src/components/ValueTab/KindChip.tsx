import Chip from '@material-ui/core/Chip';
import { makeStyles } from '@material-ui/core/styles';
import type { MeasureKind } from '@veecode-platform/backstage-plugin-platform-value-common';
import { useValueTranslation } from '../../translations';

const CHIPS = {
  measured: {
    label: 'badge.measured',
    color: 'primary',
    variant: 'default',
  },
  estimated: {
    label: 'badge.estimated',
    color: 'default',
    variant: 'outlined',
  },
} as const satisfies Record<
  MeasureKind,
  {
    label: 'badge.measured' | 'badge.estimated';
    color: 'primary' | 'default';
    variant: 'default' | 'outlined';
  }
>;

// The Backstage theme gives every Chip a right and bottom margin, which
// pushes it off the centre line of the text beside it.
const useStyles = makeStyles({ chip: { margin: 0 } });

export const KindChip = ({ kind }: { kind: MeasureKind }) => {
  const classes = useStyles();
  const t = useValueTranslation();
  const chip = CHIPS[kind];
  return (
    <Chip
      size="small"
      className={classes.chip}
      label={t(chip.label)}
      color={chip.color}
      variant={chip.variant}
    />
  );
};
