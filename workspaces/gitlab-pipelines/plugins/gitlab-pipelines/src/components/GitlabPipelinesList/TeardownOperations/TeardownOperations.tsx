import { FC, useEffect, useState } from 'react';
import Box from '@material-ui/core/Box';
import Card from '@material-ui/core/Card';
import CardContent from '@material-ui/core/CardContent';
import CardHeader from '@material-ui/core/CardHeader';
import Table from '@material-ui/core/Table';
import TableBody from '@material-ui/core/TableBody';
import TableCell from '@material-ui/core/TableCell';
import TableHead from '@material-ui/core/TableHead';
import TableRow from '@material-ui/core/TableRow';
import Typography from '@material-ui/core/Typography';
import { TeardownOperationDto, TeardownState } from '@veecode-platform/gitlab-pipelines-common';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import { useGitlabPipelinesContext } from '../../../context';
import GitlabIcon from '../../../assets/gitlabIcon';
import {
  CheckOkIcon,
  CircleChevronsRight,
  CircleCloseOutline,
  ClockIcon,
  WarningIcon,
} from '../../shared';
import { useTeardownOperationsStyles } from './styles';
import { TeardownOperationsProps } from './types';

dayjs.extend(relativeTime);

const TEARDOWN_STATE_LABEL: Record<TeardownState, string> = {
  pending: 'Pending',
  failed: 'Failed',
  superseded: 'Superseded',
  consumed: 'Consumed',
  flagged: 'Flagged',
};

const TEARDOWN_STATE_ICON: Record<TeardownState, FC> = {
  pending: ClockIcon,
  failed: CircleCloseOutline,
  superseded: CircleChevronsRight,
  consumed: CheckOkIcon,
  flagged: WarningIcon,
};

const TeardownStateBadge: FC<{ state: TeardownState }> = ({ state }) => {
  const classes = useTeardownOperationsStyles();
  const Icon = TEARDOWN_STATE_ICON[state];
  return (
    <Box className={classes.state}>
      <Icon /> {TEARDOWN_STATE_LABEL[state]}
    </Box>
  );
};

export const TeardownOperationsList: FC<TeardownOperationsProps> = ({ items }) => {
  const classes = useTeardownOperationsStyles();

  const TitleBar = (
    <Typography className={classes.title}>
      <GitlabIcon />
      Teardown Operations
    </Typography>
  );

  return (
    <Card>
      <CardHeader title={TitleBar} />
      <CardContent>
        <Table size="small" aria-label="teardown operations">
          <TableHead>
            <TableRow>
              <TableCell>State</TableCell>
              <TableCell>Requested by</TableCell>
              <TableCell>Requested at</TableCell>
              <TableCell>Unregister commit</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {items.map(op => (
              <TableRow key={op.id}>
                <TableCell>
                  <TeardownStateBadge state={op.state} />
                </TableCell>
                <TableCell>{op.requesterRef}</TableCell>
                <TableCell>
                  <time>{dayjs(op.createdAt).fromNow()}</time>
                </TableCell>
                <TableCell className={classes.sha}>
                  {op.state === 'consumed' && op.unregisterCommitSha
                    ? op.unregisterCommitSha.slice(0, 7)
                    : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
};

export const TeardownOperations = () => {
  const { listTeardowns } = useGitlabPipelinesContext();
  const [operations, setOperations] = useState<TeardownOperationDto[]>([]);

  useEffect(() => {
    listTeardowns().then(setOperations);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (operations.length === 0) {
    return null;
  }

  return <TeardownOperationsList items={operations} />;
};
