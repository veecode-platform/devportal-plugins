import { FC } from 'react';
import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
import Alert from '@material-ui/lab/Alert';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { CostPerAppTable } from '../../api/CostPerAppClient';
import {
  CoverageNote,
  Load,
  LINE_LABEL_KEYS,
  SectionError,
} from '../costShared';
import { COLUMN_LABEL_KEYS } from './AppsTable';
import { incompleteRowCount, linesLeftOut } from './appCostModel';

/** What stops the month's figures from being read as they are: a failed read, or apps with no total. */
export const MonthProblem: FC<{
  load: Load<CostPerAppTable>;
  onRetry: () => void;
}> = ({ load, onRetry }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  if (load.status === 'error') {
    const { message, source, status } = load.error;
    return (
      <Box mb={2}>
        <SectionError
          source={source}
          status={status}
          message={
            message
              ? t('adminCost.tableError' as any, { error: message })
              : t('adminCost.tableErrorFallback')
          }
          onRetry={onRetry}
        />
      </Box>
    );
  }
  const incomplete =
    load.status === 'ok' ? incompleteRowCount(load.value.rows) : 0;
  if (incomplete === 0) return null;
  return (
    <Box mb={2}>
      <Alert severity="warning">
        {incomplete === 1
          ? t('adminCost.incompleteOne')
          : t('adminCost.incompleteMany' as any, {
              count: String(incomplete),
            })}
      </Alert>
    </Box>
  );
};

/** Under the cards: the days measured, the lines the totals leave out, and the settings with no value. */
export const MonthCoverage: FC<{ load: Load<CostPerAppTable> }> = ({
  load,
}) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  if (load.status !== 'ok') return null;
  const leftOut = linesLeftOut(load.value.rows);
  return (
    <Box mt={2}>
      <CoverageNote
        coverage={load.value.coverage}
        leftOut={
          leftOut.length > 0
            ? t('adminCost.leftOut' as any, {
                lines: leftOut.map(key => t(LINE_LABEL_KEYS[key])).join(', '),
              })
            : null
        }
      />
      {load.value.missingSettings?.map(({ setting, lines }) => (
        <Typography
          key={setting}
          variant="body2"
          color="textSecondary"
          component="div"
        >
          {t('adminCost.missingSetting' as any, {
            setting,
            lines: lines.map(line => t(COLUMN_LABEL_KEYS[line])).join(', '),
          })}
        </Typography>
      ))}
    </Box>
  );
};
