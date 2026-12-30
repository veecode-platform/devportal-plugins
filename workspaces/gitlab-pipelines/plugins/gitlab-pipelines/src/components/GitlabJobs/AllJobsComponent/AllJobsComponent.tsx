import { FC, useEffect, useState } from 'react';
import {
  ErrorBoundary,
  Progress,
  ResponseErrorPanel,
} from '@backstage/core-components';
import Box from '@material-ui/core/Box';
import Card from '@material-ui/core/Card';
import CardContent from '@material-ui/core/CardContent';
import CardHeader from '@material-ui/core/CardHeader';
import CircularProgress from '@material-ui/core/CircularProgress';
import IconButton from '@material-ui/core/IconButton';
import Typography from '@material-ui/core/Typography';
import useAsync from 'react-use/lib/useAsync';
import { MissingAnnotationEmptyState } from '@backstage/plugin-catalog-react';
import { SelectBranch } from '../../SelectBranch';
import CachedIcon from '@material-ui/icons/Cached';
import { JobItem } from '../JobItem';
import GitlabIcon from '../../../assets/gitlabIcon';
import { useAllJobsComponentStyles } from './styles';
import { JobItemProps } from './types';
import { useGitlabPipelinesContext } from '../../../context';
import { GITLAB_JOBS_ANNOTATION } from '../../../utils/constants';
import { addJobsAnnotation } from '../../../context/state';

export const Cards: FC<JobItemProps> = props => {
  const [loading, setLoading] = useState<boolean>(false);
  const [branchError, setBranchError] = useState<Error>();
  const classes = useAllJobsComponentStyles();
  const { branch } = useGitlabPipelinesContext();
  const { items, updateData } = props;

  const refresh = () => {
    setLoading(true);
    setTimeout(() => {
      updateData();
      setLoading(false);
    }, 1500);
  };

  const TitleBar = (
    <>
      <Typography className={classes.title}>
        <GitlabIcon />
        Gitlab Jobs
      </Typography>
    </>
  );

  const ActionsCard = (
    <Box className={classes.options}>
      <SelectBranch onError={setBranchError} />

      <IconButton
        aria-label="Refresh"
        title="Refresh"
        onClick={() => refresh()}
        className={classes.buttonRefresh}
      >
        <CachedIcon />
      </IconButton>
    </Box>
  );

  if (branchError) {
    return <ResponseErrorPanel error={branchError} />;
  }

  return (
    <Card>
      <CardHeader title={TitleBar} action={ActionsCard} />
      <CardContent className={classes.workflowsGroup}>
        {loading ? (
          <Box className={classes.loadingComponent}>
            {' '}
            <CircularProgress />{' '}
          </Box>
        ) : (
          <>
            {branch === '' ? (
              <Box className={classes.loadingComponent}>
                <CircularProgress />
              </Box>
            ) : (
              items.map(item => (
                <JobItem
                  id={item.id}
                  key={item.id}
                  name={item.label}
                  variable={item.var}
                  tooltip={item.tooltip}
                  status={item.status}
                />
              ))
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
};

export const AllJobsComponent = () => {
  const {
    branch,
    jobsAnnotations,
    dispatchJobsByAnnotation,
    jobsByAnnotation,
  } = useGitlabPipelinesContext();

  // Fills the list once. After that it holds the pipelines that the entries
  // started, so nothing writes an older copy of it back.
  const updateData = () => {
    if (!jobsByAnnotation)
      dispatchJobsByAnnotation(addJobsAnnotation(jobsAnnotations!));
  };

  useEffect(() => {
    updateData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branch]);

  const { loading, error } = useAsync(async (): Promise<void> => {
    updateData();
  }, []);

  if (loading) {
    return <Progress />;
  }

  if (error) {
    return <ResponseErrorPanel error={error} />;
  }

  if (!jobsAnnotations) {
    return <MissingAnnotationEmptyState annotation={GITLAB_JOBS_ANNOTATION} />;
  }

  return (
    <ErrorBoundary>
      <Cards items={jobsByAnnotation || []} updateData={updateData} />
    </ErrorBoundary>
  );
};
