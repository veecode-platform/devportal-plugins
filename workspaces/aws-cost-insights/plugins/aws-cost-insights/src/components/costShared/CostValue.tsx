import { FC } from 'react';
import ButtonBase from '@material-ui/core/ButtonBase';
import Tooltip from '@material-ui/core/Tooltip';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { formatUsd } from '../../api/CostPerAppClient';
import { TABULAR_NUMS } from './format';

// A missing value is a dash with its reason, never a zero. The dash is a
// button so the reason also opens from the keyboard, not by hover only.
export const CostValue: FC<{ value: number | null; bold?: boolean }> = ({
  value,
  bold,
}) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  if (value === null) {
    return (
      <Tooltip title={t('costShared.unmeasuredHelp')}>
        <ButtonBase disableRipple aria-label={t('costShared.unmeasured')}>
          —
        </ButtonBase>
      </Tooltip>
    );
  }
  return (
    <span style={{ ...TABULAR_NUMS, fontWeight: bold ? 700 : undefined }}>
      {formatUsd(value)}
    </span>
  );
};
