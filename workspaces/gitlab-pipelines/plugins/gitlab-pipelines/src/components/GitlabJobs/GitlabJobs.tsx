import Grid from '@material-ui/core/Grid';
import { AllJobsComponent } from './AllJobsComponent'
import { GitlabPipelinesProvider } from '../../context'

export const GitlabJobs = () => {

    return (
        <GitlabPipelinesProvider>
            <Grid item >
                <AllJobsComponent/>
            </Grid>
        </GitlabPipelinesProvider>
    )
}
