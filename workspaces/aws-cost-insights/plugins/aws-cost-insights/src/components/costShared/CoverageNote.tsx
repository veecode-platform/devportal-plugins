import { CSSProperties, FC } from 'react';
import Alert from '@material-ui/lab/Alert';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { Coverage } from '../../api/CostPerAppClient';

/** Says how many days of the period each source measured, when one missed some. */
export const CoverageNote: FC<{
  coverage?: Coverage;
  style?: CSSProperties;
}> = ({ coverage, style }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  if (
    !coverage ||
    Math.min(coverage.clusterDays, coverage.databaseDays, coverage.filesDays) >=
      coverage.periodDays
  ) {
    return null;
  }
  return (
    <Alert severity="info" style={style}>
      {t('costShared.coverage' as any, {
        period: String(coverage.periodDays),
        cluster: String(coverage.clusterDays),
        database: String(coverage.databaseDays),
        files: String(coverage.filesDays),
      })}
    </Alert>
  );
};
