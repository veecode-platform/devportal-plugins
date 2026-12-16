import { CSSProperties, FC } from 'react';
import Alert from '@material-ui/lab/Alert';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { Coverage } from '../../api/CostPerAppClient';

/** Says how many days of the period have cluster data, when some are missing. */
export const CoverageNote: FC<{
  coverage?: Coverage;
  style?: CSSProperties;
}> = ({ coverage, style }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  if (!coverage || coverage.measuredDays >= coverage.periodDays) {
    return null;
  }
  return (
    <Alert severity="info" style={style}>
      {t('costShared.coverage' as any, {
        measured: String(coverage.measuredDays),
        period: String(coverage.periodDays),
      })}
    </Alert>
  );
};
