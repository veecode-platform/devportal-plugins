import { FC } from 'react';
import FormControl from '@material-ui/core/FormControl';
import InputLabel from '@material-ui/core/InputLabel';
import MenuItem from '@material-ui/core/MenuItem';
import Select from '@material-ui/core/Select';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { isOpenMonth } from '../../api/CostPerAppClient';
import { CONTROL_WIDTH } from './CostGrid';
import { formatMonth } from './format';

export const MonthSelect: FC<{
  id: string;
  months: string[];
  value: string;
  today: Date;
  onChange: (month: string) => void;
}> = ({ id, months, value, today, onChange }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const locale = t('costShared.locale');
  return (
    <FormControl
      variant="outlined"
      size="small"
      style={{ width: CONTROL_WIDTH }}
    >
      <InputLabel id={`${id}-label`}>{t('costShared.monthLabel')}</InputLabel>
      <Select
        labelId={`${id}-label`}
        id={id}
        value={value}
        label={t('costShared.monthLabel')}
        onChange={event => onChange(event.target.value as string)}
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
      </Select>
    </FormControl>
  );
};
