import { useCallback, useEffect, useState } from 'react';
import { Link } from '@backstage/core-components';
import IconButton from '@material-ui/core/IconButton';
import Table from '@material-ui/core/Table';
import TableBody from '@material-ui/core/TableBody';
import TableCell from '@material-ui/core/TableCell';
import TableHead from '@material-ui/core/TableHead';
import TableRow from '@material-ui/core/TableRow';
import Tooltip from '@material-ui/core/Tooltip';
import PlayArrowIcon from '@material-ui/icons/PlayArrow';
import ReplayIcon from '@material-ui/icons/Replay';
import CancelIcon from '@material-ui/icons/Cancel';
import { JobDto, PipelineVariable } from '@veecode-platform/gitlab-pipelines-common';
import { useGitlabPipelinesContext } from '../../../context';
import { ModalComponent } from '../../ModalComponent';
import { StatusComponent } from '../../StatusComponent';

const isSafeUrl = (url: string): boolean => {
  try {
    const parsedUrl = new URL(url);
    return parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:';
  } catch {
    return false;
  }
};

export const PipelineJobs = ({ pipelineId }: { pipelineId: number }) => {
  const { listJobs, playJob, retryJob, cancelJob, canPlay, canCancel } = useGitlabPipelinesContext();
  const [jobs, setJobs] = useState<JobDto[]>([]);
  const [busy, setBusy] = useState<number | null>(null);
  const [playing, setPlaying] = useState<JobDto | null>(null);

  const refresh = useCallback(
    async () => setJobs(await listJobs(pipelineId)),
    [listJobs, pipelineId],
  );

  useEffect(() => {
    refresh();
  }, [refresh]);

  const run = async (id: number, fn: () => Promise<unknown>) => {
    setBusy(id);
    try {
      await fn();
      await refresh();
    } finally {
      setBusy(null);
    }
  };

  const onConfirmPlay = async (variables: PipelineVariable[]) => {
    if (!playing) return;
    const job = playing;
    setPlaying(null);
    await run(job.id, () => playJob(job.id, variables));
  };

  return (
    <>
      <Table size="small" aria-label="pipeline jobs">
        <TableHead>
          <TableRow>
            <TableCell>Stage</TableCell>
            <TableCell>Job</TableCell>
            <TableCell>Status</TableCell>
            <TableCell align="right">Actions</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {jobs.map(job => (
            <TableRow key={job.id}>
              <TableCell>{job.stage}</TableCell>
              <TableCell>
                {isSafeUrl(job.webUrl) ? (
                  <Link to={job.webUrl} target="_blank" rel="noopener">
                    {job.name}
                  </Link>
                ) : (
                  job.name
                )}
              </TableCell>
              <TableCell>
                <StatusComponent status={job.status} />
              </TableCell>
              <TableCell align="right">
                {canPlay && job.manual && (
                  <Tooltip title="Play manual job">
                    <IconButton
                      aria-label="play"
                      size="small"
                      disabled={busy === job.id}
                      onClick={() => setPlaying(job)}
                    >
                      <PlayArrowIcon />
                    </IconButton>
                  </Tooltip>
                )}
                {canPlay && (job.status === 'failed' || job.status === 'canceled') && (
                  <Tooltip title="Retry">
                    <IconButton
                      aria-label="retry"
                      size="small"
                      disabled={busy === job.id}
                      onClick={() => run(job.id, () => retryJob(job.id))}
                    >
                      <ReplayIcon />
                    </IconButton>
                  </Tooltip>
                )}
                {canCancel && (job.status === 'running' || job.status === 'pending') && (
                  <Tooltip title="Cancel">
                    <IconButton
                      aria-label="cancel"
                      size="small"
                      disabled={busy === job.id}
                      onClick={() => run(job.id, () => cancelJob(job.id))}
                    >
                      <CancelIcon />
                    </IconButton>
                  </Tooltip>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {playing && (
        <ModalComponent
          open
          title={`Play "${playing.name}" with variables`}
          onClose={() => setPlaying(null)}
          onConfirm={onConfirmPlay}
        />
      )}
    </>
  );
};
