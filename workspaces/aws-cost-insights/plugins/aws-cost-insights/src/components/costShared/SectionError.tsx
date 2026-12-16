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
  onRetry?: () => void;
}> = ({ source, message, onRetry }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const sourceKey = sourceLabelKey(source);
  const text = sourceKey
    ? t('costShared.sourceError' as any, { source: t(sourceKey) })
    : message ?? t('costShared.loadError');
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
