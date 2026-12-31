import { FC } from 'react';
import Button from '@material-ui/core/Button';
import Alert from '@material-ui/lab/Alert';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { sourceLabelKey } from './lines';

// One section failing leaves the rest of the page working.
export const SectionError: FC<{
  source?: string;
  message?: string;
  /** HTTP status of the failed read. A 403 names the permission that is missing. */
  status?: number;
  onRetry?: () => void;
}> = ({ source, message, status, onRetry }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const sourceKey = sourceLabelKey(source);
  const failure = sourceKey
    ? t('costShared.sourceError' as any, { source: t(sourceKey) })
    : message ?? t('costShared.loadError');
  const text = status === 403 ? t('costShared.forbidden') : failure;
  return (
    <Alert
      severity="warning"
      action={
        onRetry ? (
          <Button color="inherit" size="small" onClick={onRetry}>
            {t('costShared.retry')}
          </Button>
        ) : undefined
      }
    >
      {text}
    </Alert>
  );
};
