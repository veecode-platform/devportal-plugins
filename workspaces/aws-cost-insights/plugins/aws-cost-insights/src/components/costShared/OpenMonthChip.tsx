import { FC } from 'react';
import Chip from '@material-ui/core/Chip';
import ScheduleIcon from '@material-ui/icons/Schedule';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';

export const OpenMonthChip: FC = () => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  return (
    <Chip
      size="small"
      variant="outlined"
      icon={<ScheduleIcon />}
      label={t('costShared.openMonth')}
    />
  );
};
