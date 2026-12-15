import { Button, Typography } from '@material-ui/core';
import { Alert } from '@material-ui/lab';
import { useApi } from '@backstage/core-plugin-api';
import type { SourceStatus } from '@veecode-platform/backstage-plugin-platform-value-common';
import useAsyncFn from 'react-use/esm/useAsyncFn';
import { platformValueApiRef } from '../../api';
import { formatDateTime } from './format';
import { SOURCE_LABELS } from './labels';

const RETRY_AFTER_COLLECT_MS = 3000;

export const CollectionStatus = ({
  sources,
  onCollected,
}: {
  sources: SourceStatus[];
  onCollected: () => void;
}) => {
  const api = useApi(platformValueApiRef);
  const [collection, collectNow] = useAsyncFn(async () => {
    await api.collectNow();
    await new Promise(resolve => setTimeout(resolve, RETRY_AFTER_COLLECT_MS));
    onCollected();
  }, [api, onCollected]);

  return (
    <section aria-label="Collection status">
      {sources
        .filter(source => source.configured)
        .map(source => (
          <div key={source.id}>
            <Typography variant="body2">
              {`${SOURCE_LABELS[source.id]}: ${
                source.lastSuccessAt
                  ? `last collected ${formatDateTime(source.lastSuccessAt)}`
                  : 'not collected yet'
              }`}
            </Typography>
            {source.lastError && (
              <Alert severity="warning">
                {`${SOURCE_LABELS[source.id]}: ${source.lastError}`}
              </Alert>
            )}
          </div>
        ))}
      <Button
        variant="outlined"
        size="small"
        disabled={collection.loading}
        onClick={() => collectNow()}
      >
        Collect now
      </Button>
      {collection.error && (
        <Alert severity="error">
          {`Collection could not start: ${collection.error.message}`}
        </Alert>
      )}
    </section>
  );
};
