import { stringifyEntityRef } from '@backstage/catalog-model';
import { useEntity } from '@backstage/plugin-catalog-react';
import Grid from '@material-ui/core/Grid';
import { AllJobsComponent } from './AllJobsComponent';
import { GitlabPipelinesProvider } from '../../context';

export const GitlabJobs = () => {
  const { entity } = useEntity();

  // The entity page changes the entity in place. The key starts the state again.
  return (
    <GitlabPipelinesProvider key={stringifyEntityRef(entity)}>
      <Grid item>
        <AllJobsComponent />
      </Grid>
    </GitlabPipelinesProvider>
  );
};
