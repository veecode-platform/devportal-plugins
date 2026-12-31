import { FC, useState } from 'react';
import Box from '@material-ui/core/Box';
import Button from '@material-ui/core/Button';
import Dialog from '@material-ui/core/Dialog';
import DialogActions from '@material-ui/core/DialogActions';
import DialogContent from '@material-ui/core/DialogContent';
import DialogTitle from '@material-ui/core/DialogTitle';
import FormControl from '@material-ui/core/FormControl';
import InputLabel from '@material-ui/core/InputLabel';
import ListSubheader from '@material-ui/core/ListSubheader';
import MenuItem from '@material-ui/core/MenuItem';
import Select from '@material-ui/core/Select';
import TextField from '@material-ui/core/TextField';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { isOpenMonth } from '../../api/CostPerAppClient';
import { CONTROL_WIDTH } from './CostGrid';
import { formatDay, formatMonth } from './format';
import {
  MAX_PERIOD_DAYS,
  PRESET_DAYS,
  PeriodChoice,
  dayOf,
  daysIn,
  periodOf,
} from './period';

const PRESET_LABEL_KEYS = {
  30: 'periodSelect.past30Days',
  60: 'periodSelect.past60Days',
  90: 'periodSelect.past90Days',
  180: 'periodSelect.past180Days',
} as const;

const CUSTOM = 'custom';

export function usePeriodLabel(): (choice: PeriodChoice) => string {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const locale = t('costShared.locale');
  return choice => {
    switch (choice.kind) {
      case 'month':
        return formatMonth(choice.month, locale);
      case 'days':
        return t(PRESET_LABEL_KEYS[choice.days]);
      default:
        return `${formatDay(choice.first, locale)} – ${formatDay(
          choice.last,
          locale,
        )}`;
    }
  };
}

const CustomPeriodDialog: FC<{
  today: Date;
  onClose: () => void;
  onApply: (choice: PeriodChoice) => void;
}> = ({ today, onClose, onApply }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const month = periodOf({ kind: 'days', days: 30 }, today);
  const [first, setFirst] = useState(month.from);
  const [last, setLast] = useState(dayOf(today));

  let problem: string | null = null;
  if (first && last) {
    const days = daysIn(periodOf({ kind: 'custom', first, last }, today));
    if (days < 1) problem = t('periodSelect.invalidRange');
    if (days > MAX_PERIOD_DAYS) {
      problem = t('periodSelect.tooLong' as any, {
        days: String(MAX_PERIOD_DAYS),
      });
    }
  }

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{t('periodSelect.customTitle')}</DialogTitle>
      <DialogContent>
        <Box display="flex" flexDirection="column" style={{ gap: 16 }} pt={1}>
          <TextField
            label={t('periodSelect.startDate')}
            type="date"
            value={first}
            onChange={event => setFirst(event.target.value)}
            InputLabelProps={{ shrink: true }}
            inputProps={{ max: dayOf(today) }}
            variant="outlined"
            size="small"
            fullWidth
          />
          <TextField
            label={t('periodSelect.endDate')}
            type="date"
            value={last}
            onChange={event => setLast(event.target.value)}
            InputLabelProps={{ shrink: true }}
            inputProps={{ max: dayOf(today) }}
            error={problem !== null}
            helperText={problem}
            variant="outlined"
            size="small"
            fullWidth
          />
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('periodSelect.cancel')}</Button>
        <Button
          color="primary"
          variant="contained"
          disabled={!first || !last || problem !== null}
          onClick={() => onApply({ kind: 'custom', first, last })}
        >
          {t('periodSelect.apply')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

// The option the list shows for a choice: a month, a number of days, or custom.
function selectedOf(value: PeriodChoice): string {
  if (value.kind === 'month') return value.month;
  if (value.kind === 'days') return String(value.days);
  return CUSTOM;
}

/** One list of periods: the months, if the caller has any, the last days, and a period of one's own. */
export const PeriodSelect: FC<{
  id: string;
  value: PeriodChoice;
  today: Date;
  months?: ReadonlyArray<string>;
  onChange: (choice: PeriodChoice) => void;
}> = ({ id, value, today, months = [], onChange }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const locale = t('costShared.locale');
  const label = usePeriodLabel();
  const [dialogOpen, setDialogOpen] = useState(false);

  const selected = selectedOf(value);

  const choose = (next: string) => {
    if (next === CUSTOM) return;
    const days = PRESET_DAYS.find(preset => String(preset) === next);
    onChange(
      days === undefined
        ? { kind: 'month', month: next }
        : { kind: 'days', days },
    );
  };

  return (
    <>
      <FormControl
        variant="outlined"
        size="small"
        style={{ width: CONTROL_WIDTH }}
      >
        <InputLabel id={`${id}-label`}>{t('periodSelect.label')}</InputLabel>
        <Select
          labelId={`${id}-label`}
          id={id}
          value={selected}
          label={t('periodSelect.label')}
          renderValue={() =>
            value.kind === 'month' && isOpenMonth(value.month, today)
              ? t('costShared.monthInProgress' as any, { month: label(value) })
              : label(value)
          }
          onChange={event => choose(event.target.value as string)}
        >
          {months.map(month => (
            <MenuItem key={month} value={month}>
              {isOpenMonth(month, today)
                ? t('costShared.monthInProgress' as any, {
                    month: formatMonth(month, locale),
                  })
                : formatMonth(month, locale)}
            </MenuItem>
          ))}
          {months.length > 0 && (
            <ListSubheader disableSticky>
              {t('periodSelect.otherPeriods')}
            </ListSubheader>
          )}
          {PRESET_DAYS.map(days => (
            <MenuItem key={days} value={String(days)}>
              {t(PRESET_LABEL_KEYS[days])}
            </MenuItem>
          ))}
          {/* A click, not a change, so choosing it again opens the dates again. */}
          <MenuItem value={CUSTOM} onClick={() => setDialogOpen(true)}>
            {t('periodSelect.customRange')}
          </MenuItem>
        </Select>
      </FormControl>
      {dialogOpen && (
        <CustomPeriodDialog
          today={today}
          onClose={() => setDialogOpen(false)}
          onApply={choice => {
            setDialogOpen(false);
            onChange(choice);
          }}
        />
      )}
    </>
  );
};
