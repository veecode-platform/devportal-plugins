import { stringifyEntityRef } from '@backstage/catalog-model';
import { useEntity } from '@backstage/plugin-catalog-react';
import Grid from '@material-ui/core/Grid';
import { PipelinesTable } from './PipelinesTable';
import { TeardownOperations } from './TeardownOperations';
import { GitlabPipelinesProvider } from '../../context';

export const GitlabPipelinesList = () => {
  const { entity } = useEntity();

  // The entity page changes the entity in place. The key starts the state again.
  return (
    <GitlabPipelinesProvider key={stringifyEntityRef(entity)}>
      <Grid container spacing={3} direction="column">
        <Grid item>
          <PipelinesTable />
        </Grid>
        <Grid item>
          <TeardownOperations />
        </Grid>
      </Grid>
    </GitlabPipelinesProvider>
  );
};
