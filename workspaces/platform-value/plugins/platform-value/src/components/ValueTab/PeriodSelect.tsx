import MenuItem from '@material-ui/core/MenuItem';
import Select from '@material-ui/core/Select';
import { makeStyles } from '@material-ui/core/styles';
import { useValueTranslation } from '../../translations';
import { PERIOD_OPTIONS, type PeriodDays, isPeriodDays } from './period';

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
  const t = useValueTranslation();
  return (
    <Select
      value={value}
      disableUnderline
      className={classes.select}
      classes={{ icon: classes.icon }}
      SelectDisplayProps={{ 'aria-label': t('page.periodLabel') }}
      onChange={event => {
        const next = Number(event.target.value);
        if (isPeriodDays(next)) {
          onChange(next);
        }
      }}
    >
      {PERIOD_OPTIONS.map(days => (
        <MenuItem key={days} value={days}>
          {t('page.periodOption', { days: String(days) })}
        </MenuItem>
      ))}
    </Select>
  );
};
