import { MenuItem, Select } from '@material-ui/core';
import { makeStyles } from '@material-ui/core/styles';
import { PERIOD_OPTIONS, PeriodDays, isPeriodDays } from './period';

const useStyles = makeStyles({
  select: { color: 'inherit', minWidth: 160 },
  icon: { color: 'inherit' },
});

export const PeriodSelect = ({
  value,
  onChange,
}: {
  value: PeriodDays;
  onChange: (days: PeriodDays) => void;
}) => {
  const classes = useStyles();
  return (
    <Select
      value={value}
      disableUnderline
      className={classes.select}
      classes={{ icon: classes.icon }}
      SelectDisplayProps={{ 'aria-label': 'Period' }}
      onChange={event => {
        const next = Number(event.target.value);
        if (isPeriodDays(next)) {
          onChange(next);
        }
      }}
    >
      {PERIOD_OPTIONS.map(days => (
        <MenuItem key={days} value={days}>
          {`Last ${days} days`}
        </MenuItem>
      ))}
    </Select>
  );
};
