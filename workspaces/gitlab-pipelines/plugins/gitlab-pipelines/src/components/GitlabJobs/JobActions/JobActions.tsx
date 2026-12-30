import { FC, useEffect } from 'react';
import PlayArrowIcon from '@material-ui/icons/PlayArrow';
import RefreshIcon from '@material-ui/icons/Refresh';
import Box from '@material-ui/core/Box';
import Tooltip from '@material-ui/core/Tooltip';
import { GitlabPipelinesStatus } from '../../../utils/enums/GitlabPipelinesStatus';
import { useGitlabPipelinesContext } from '../../../context';
import { JobActionsProps } from './types';
import { useJobActionsStyles } from './styles';
import { updateJobAnnotation } from '../../../context/state';

const READ_INTERVAL_MS = 10_000;

// In these GitLab does nothing more by itself: the pipeline ended, or it waits
// for a person (manual, blocked). Every other status still changes, `scheduled`
// included, and a status that this list does not know is taken as one of those.
const AT_REST: string[] = [
  GitlabPipelinesStatus.idle,
  GitlabPipelinesStatus.success,
  GitlabPipelinesStatus.failed,
  GitlabPipelinesStatus.failedWithWarnings,
  GitlabPipelinesStatus.canceled,
  GitlabPipelinesStatus.skipped,
  GitlabPipelinesStatus.manual,
  GitlabPipelinesStatus.blocked,
];
const isAtRest = (status: string) =>
  AT_REST.includes(status.toLocaleLowerCase());

export const JobActions: FC<JobActionsProps> = props => {
  const {
    runNewPipeline,
    getPipeline,
    cancelPipeline,
    jobsByAnnotation,
    dispatchJobsByAnnotation,
    canTrigger,
    canCancel,
  } = useGitlabPipelinesContext();
  const { clickable, inProgress } = useJobActionsStyles();
  const { id, variable, status } = props;
  const { pipelineId, starting } =
    jobsByAnnotation?.find(job => job.id === id) ?? {};

  // Follows the pipeline that this entry started. The id is kept in the context,
  // so a refresh of the card, which mounts this again, reads the pipeline again.
  useEffect(() => {
    if (pipelineId === undefined) return undefined;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    const read = async () => {
      const pipeline = await getPipeline(pipelineId, { silent: failures > 0 });
      if (!active) return;
      if (pipeline) {
        dispatchJobsByAnnotation(
          updateJobAnnotation(id, {
            status: pipeline.status as GitlabPipelinesStatus,
          }),
        );
        if (isAtRest(pipeline.status)) return;
      }
      // While the reads fail, the last status stays and each wait is longer.
      failures = pipeline ? 0 : failures + 1;
      timer = setTimeout(read, READ_INTERVAL_MS * Math.min(failures + 1, 6));
    };
    read();
    return () => {
      active = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, pipelineId]);

  const isRunning = pipelineId !== undefined && !isAtRest(status);
  if (!status || !(isRunning ? canCancel : canTrigger)) return null;

  const handleStartJob = async () => {
    dispatchJobsByAnnotation(updateJobAnnotation(id, { starting: true }));
    const pipeline = await runNewPipeline([{ key: variable, value: 'true' }]);
    dispatchJobsByAnnotation(
      updateJobAnnotation(id, {
        starting: false,
        ...(pipeline && {
          pipelineId: pipeline.id,
          status: pipeline.status as GitlabPipelinesStatus,
        }),
      }),
    );
  };

  const handleStopJob = async () => {
    const pipeline = await cancelPipeline(pipelineId);
    if (pipeline) {
      dispatchJobsByAnnotation(
        updateJobAnnotation(id, {
          status: pipeline.status as GitlabPipelinesStatus,
        }),
      );
    }
  };

  const button = (icon: JSX.Element) => (
    <Box role="button" aria-disabled={!variable} className={clickable}>
      {icon}
    </Box>
  );

  if (isRunning) {
    return button(
      <Tooltip title="Stop" placement="top">
        <RefreshIcon onClick={handleStopJob} className={inProgress} />
      </Tooltip>,
    );
  }

  if (!variable || starting) {
    return button(
      <Tooltip
        title={
          variable ? 'Starting' : 'The gitlab.com/jobs entry has no variable'
        }
        placement="top"
      >
        <PlayArrowIcon color="disabled" style={{ cursor: 'not-allowed' }} />
      </Tooltip>,
    );
  }

  return button(
    <Tooltip title="Run" placement="top">
      <PlayArrowIcon onClick={handleStartJob} />
    </Tooltip>,
  );
};
