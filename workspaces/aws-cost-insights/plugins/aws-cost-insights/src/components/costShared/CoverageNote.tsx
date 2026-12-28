import { CSSProperties, FC } from 'react';
import Alert from '@material-ui/lab/Alert';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { Coverage } from '../../api/CostPerAppClient';

/** Says how many days of the period each source measured, when one missed some, and what the totals leave out. */
export const CoverageNote: FC<{
  coverage?: Coverage;
  /** The sentence on the lines the totals leave out, if any. */
  leftOut?: string | null;
  style?: CSSProperties;
}> = ({ coverage, leftOut = null, style }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const missedDays =
    coverage !== undefined &&
    Math.min(coverage.clusterDays, coverage.databaseDays, coverage.filesDays) <
      coverage.periodDays;
  const databaseHours = (coverage?.databaseDays ?? 0) * 24;
  const loadHours = coverage?.databaseLoadHours ?? databaseHours;
  const missedHours = loadHours < databaseHours;
  if (!missedDays && !missedHours && leftOut === null) {
    return null;
  }
  return (
    <Alert severity="info" style={style}>
      {missedDays && (
        <div>
          {t('costShared.coverage' as any, {
            period: String(coverage.periodDays),
            cluster: String(coverage.clusterDays),
            database: String(coverage.databaseDays),
            files: String(coverage.filesDays),
          })}
        </div>
      )}
      {missedHours && (
        <div>
          {t('costShared.databaseHours' as any, {
            measured: String(loadHours),
            total: String(databaseHours),
          })}
        </div>
      )}
      {leftOut !== null && <div>{leftOut}</div>}
    </Alert>
  );
};
