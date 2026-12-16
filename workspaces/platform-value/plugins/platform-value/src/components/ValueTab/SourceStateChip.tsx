import Chip from '@material-ui/core/Chip';
import { makeStyles } from '@material-ui/core/styles';
import type { SourceState } from '@veecode-platform/backstage-plugin-platform-value-common';
import { useValueTranslation } from '../../translations';

const STATE_KEYS = {
  'up-to-date': 'sources.states.upToDate',
  stale: 'sources.states.late',
  failing: 'sources.states.failing',
  'never-collected': 'sources.states.neverCollected',
  'not-configured': 'sources.states.notConfigured',
} as const satisfies Record<SourceState, string>;

const useStyles = makeStyles(theme => ({
  // The Backstage theme gives every Chip a right and bottom margin, which
  // pushes it off the centre line of the text beside it.
  chip: { margin: 0 },
  'up-to-date': {
    backgroundColor: theme.palette.success.main,
    color: theme.palette.success.contrastText,
  },
  stale: {
    backgroundColor: theme.palette.warning.main,
    color: theme.palette.warning.contrastText,
  },
  failing: {
    backgroundColor: theme.palette.error.main,
    color: theme.palette.error.contrastText,
  },
  'never-collected': {},
  'not-configured': {},
}));

export const SourceStateChip = ({
  state,
  label,
}: {
  state: SourceState;
  label?: string;
}) => {
  const t = useValueTranslation();
  const classes = useStyles();
  return (
    <Chip
      size="small"
      label={label ?? t(STATE_KEYS[state])}
      className={`${classes.chip} ${classes[state]}`}
    />
  );
};
