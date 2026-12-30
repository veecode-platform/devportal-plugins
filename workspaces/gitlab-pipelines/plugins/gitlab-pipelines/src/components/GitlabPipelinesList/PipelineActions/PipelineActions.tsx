import { FC, useState } from 'react';
import PlayArrowIcon from '@material-ui/icons/PlayArrow';
import RefreshIcon from '@material-ui/icons/Refresh';
import CachedIcon from '@material-ui/icons/Cached';
import AccessTimeIcon from '@material-ui/icons/AccessTime';
import Box from '@material-ui/core/Box';
import Button from '@material-ui/core/Button';
import Tooltip from '@material-ui/core/Tooltip';
import { ModalComponent } from '../../ModalComponent/ModalComponent';
import { GitlabPipelinesStatus } from '../../../utils/enums/GitlabPipelinesStatus';
import { VariablesParams } from '../../../utils/types';
import { useGitlabPipelinesContext } from '../../../context';
import { usePipelineActionsStyles } from './styles';
import { PipelineActionsProps } from './types';


export const PipelineActions : FC<PipelineActionsProps> = (props) => {

  const [showModal, setShowModal] = useState<boolean>(false);
  const { runNewPipeline, cancelPipeline , listAllPipelines, canTrigger, canCancel } = useGitlabPipelinesContext();
  const classes = usePipelineActionsStyles();
  const { status } = props;

  const isRunning = status?.toLocaleLowerCase() === GitlabPipelinesStatus.running;
  const allowed = isRunning ? canCancel : canTrigger;
  // An open dialog stays: a permission check that fails for a moment would
  // discard the variables typed in it.
  if (!status || !(allowed || showModal)) return null;

  const handleShowModal = () => setShowModal(!showModal);

  const handleStartPipeline = async (variables: VariablesParams[]) => {
    await runNewPipeline(variables);
    await listAllPipelines();
  }

  const handleStopPipeline = async () => {
    await cancelPipeline();
    await listAllPipelines();
  }

  const handleClickActions = (statusValue: string) => {
      if (statusValue !== GitlabPipelinesStatus.running) handleShowModal();
      else handleStopPipeline();
  }

  return (
    <>
      {status.toLocaleLowerCase() === GitlabPipelinesStatus.running && (

        <Box
          className={classes.button}
          role="button"
          onClick={() => handleClickActions(status)}
        >
          <p>Cancel Pipeline</p>
          <Tooltip title="Stop" placement="top">
            <RefreshIcon
              className={classes.inProgress}
            />
          </Tooltip>
        </Box>
      )}

      {status.toLocaleLowerCase() === GitlabPipelinesStatus.pending && (

      <Box
        className={classes.button}
        role="button"
      >
        <p>Please await ...</p>
        <Tooltip title="await... pending" placement="top">
          <AccessTimeIcon />
        </Tooltip>
      </Box>
      )}
      {(status.toLocaleLowerCase() !== GitlabPipelinesStatus.running
        && status.toLocaleLowerCase() !== GitlabPipelinesStatus.pending 
        && status.toLocaleLowerCase() !== GitlabPipelinesStatus.success) &&
        (
          <Box
            className={classes.button}
            onClick={() => handleClickActions(status)}
            role="button"
          >
            <p>Run Pipeline</p>
            <Tooltip title="Run" placement="top">
              <PlayArrowIcon />
            </Tooltip>
          </Box>
        )
      }
      {(status.toLocaleLowerCase() === GitlabPipelinesStatus.success) &&
        (
          <Box
            className={classes.button}
            onClick={() => handleClickActions(status)}
            role="button"
          >
            <p>Run Pipeline</p>
            <Tooltip title="Run Again" placement="top">
              <CachedIcon />
            </Tooltip>
          </Box>
        )
      }

      {
        showModal && (
          <ModalComponent
            open={showModal}
            title="Run Gitlab Pipeline"
            subtitle={(<Box className={classes.boxInfo}>
              ℹ️ Insert the variables according to the Jobs you want to run.
              <Button
                href="https://docs.gitlab.com/ee/ci/variables/index.html"
                className={classes.buttonDocs}
                target='_blank'
              >
                Gitlab Docs
              </Button>
            </Box>)}
            onClose={handleShowModal}
            onConfirm={handleStartPipeline}
          />
        )
      }

    </>
  )
}
