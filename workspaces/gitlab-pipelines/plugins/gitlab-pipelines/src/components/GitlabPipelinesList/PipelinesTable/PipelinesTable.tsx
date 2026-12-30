import React from 'react';
import {
  Table,
  TableColumn,
  Progress,
  ResponseErrorPanel,
  Link,
  EmptyState,
  ErrorBoundary,
} from '@backstage/core-components';
import useAsync from 'react-use/lib/useAsync';
import LanguageIcon from '@material-ui/icons/Language';
import ExpandMoreIcon from '@material-ui/icons/ExpandMore';
import { Box, Typography } from '@material-ui/core';
import { SelectBranch } from '../../SelectBranch';
import { MissingAnnotationEmptyState } from '@backstage/plugin-catalog-react';
import { Entity } from '@backstage/catalog-model';
import SyncIcon from '@material-ui/icons/Sync';
import { truncateString } from '../../../utils/helpers';
import { StatusComponent } from '../../StatusComponent';
import { GitlabPipelinesStatus } from '../../../utils/enums/GitlabPipelinesStatus';
import { PipelineActions } from '../PipelineActions';
import { isGitlabAvailable } from '../../../hooks';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import duration from 'dayjs/plugin/duration';
import GitlabIcon from '../../../assets/gitlabIcon';
import { useGitlabPipelinesContext } from '../../../context';
import { usePipelinesTableStyles } from './styles';
import { DenseTableProps } from './types';
import { GITLAB_ANNOTATION } from '../../../utils/constants';
import { PipelineJobs } from '../PipelineJobs';

dayjs.extend(relativeTime);
dayjs.extend(duration);

type PipelineTableRow = {
  id: number;
  pipelineID: React.ReactNode;
  status: React.ReactNode;
  url: React.ReactNode;
  createdAt: React.ReactNode;
};

const ExpandMore = React.forwardRef<
  SVGSVGElement,
  React.ComponentProps<typeof ExpandMoreIcon>
>((props, ref) => <ExpandMoreIcon {...props} ref={ref} />);

const noPipelines = (
  <EmptyState
    missing="data"
    title="No pipelines found"
    description="GitLab returned no pipelines."
  />
);

export const DenseTable: React.FC<DenseTableProps> = props => {
  const [loading, setLoading] = React.useState<boolean>(false);
  const { listAllPipelines } = useGitlabPipelinesContext();
  const classes = usePipelinesTableStyles();
  const { items, error } = props;
  // A branch without pipelines can start its first one.
  const latestStatus = items
    ? items[0]?.status ?? GitlabPipelinesStatus.idle
    : undefined;
  // The table draws its body again when this element changes.
  const emptyContent = React.useMemo(
    () => (error ? <ResponseErrorPanel error={error} /> : noPipelines),
    [error],
  );

  const updateData = async () => {
    setLoading(true);
    await listAllPipelines();
    setTimeout(() => setLoading(false), 800);
  };

  const columns: TableColumn<PipelineTableRow>[] = [
    {
      title: 'Pipeline ID',
      field: 'pipelineID',
      width: '1fr',
      align: 'center',
    },
    { title: 'Status', field: 'status', width: '1fr', align: 'center' },
    { title: 'Url', field: 'url', width: '1fr', align: 'center' },
    { title: 'Created At', field: 'createdAt', width: 'auto', align: 'center' },
  ];

  const data: PipelineTableRow[] = (items ?? []).map(item => {
    return {
      id: item.id,
      pipelineID: <Box className={classes.item}>{item.id}</Box>,
      status: <StatusComponent status={item.status} />,
      url: (
        <Box className={classes.source}>
          <LanguageIcon />
          <Link to={item.webUrl ?? ''} title="Visite Pipeline" target="_blank">
            {truncateString(item.webUrl as string, 40)}
          </Link>
        </Box>
      ),
      createdAt: (
        <Box className={classes.item}>
          <time>{dayjs(item.createdAt.toString()).fromNow()}</time>
        </Box>
      ),
    };
  });

  const TitleBar = (
    <>
      <Typography className={classes.title}>
        <GitlabIcon />
        All Pipelines
      </Typography>
      <Box role="combobox" className={classes.options}>
        <SelectBranch />
        <Box className={classes.action}>
          <PipelineActions status={latestStatus} />
        </Box>
      </Box>
    </>
  );

  return (
    <>
      <Table<PipelineTableRow>
        style={{ width: '100%', padding: '1rem' }}
        title={TitleBar}
        options={{ search: false, paging: true }}
        columns={columns}
        data={data}
        isLoading={loading || (!items && !error)}
        emptyContent={emptyContent}
        actions={[
          {
            icon: () => <SyncIcon />,
            tooltip: 'Reload Pipelines',
            isFreeAction: true,
            onClick: () => updateData(),
          },
        ]}
        detailPanel={[
          {
            tooltip: 'Show pipeline jobs',
            render: ({ rowData }: { rowData: PipelineTableRow }) => (
              <PipelineJobs pipelineId={rowData.id} />
            ),
          },
        ]}
        icons={{ ...Table.icons, DetailPanel: ExpandMore }}
      />
    </>
  );
};

export const PipelinesTable = () => {
  const [loadingState, setLoadingState] = React.useState(true);
  const [showTable, setShowTable] = React.useState(false);
  const {
    entity,
    branch,
    listAllPipelines,
    pipelineListState,
    pipelineListError,
  } = useGitlabPipelinesContext();

  // The table holds the branch selector, so it stays after its first rows,
  // whatever GitLab answers for the next branch.
  if (!showTable && pipelineListState?.length) setShowTable(true);

  const updateData = async () => {
    await listAllPipelines();
  };

  React.useEffect(() => {
    setTimeout(() => {
      setLoadingState(false);
    }, 2000);
  }, []);

  React.useEffect(() => {
    updateData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branch]);

  const { loading, error } = useAsync(async (): Promise<void> => {
    updateData();
  }, []);

  if (loading) {
    return <Progress />;
  }

  if (!showTable && pipelineListError) {
    return <ResponseErrorPanel error={pipelineListError} />;
  }

  if (!error && !showTable) {
    return loadingState ? <Progress /> : noPipelines;
  }

  if (!isGitlabAvailable(entity as Entity)) {
    return <MissingAnnotationEmptyState annotation={GITLAB_ANNOTATION} />;
  }

  if (error) {
    return <ResponseErrorPanel error={error} />;
  }

  return (
    <ErrorBoundary>
      <DenseTable items={pipelineListState} error={pipelineListError} />
    </ErrorBoundary>
  );
};
