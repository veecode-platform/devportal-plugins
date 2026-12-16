import Card from '@material-ui/core/Card';
import CardContent from '@material-ui/core/CardContent';
import Table from '@material-ui/core/Table';
import TableBody from '@material-ui/core/TableBody';
import TableCell from '@material-ui/core/TableCell';
import TableHead from '@material-ui/core/TableHead';
import TableRow from '@material-ui/core/TableRow';
import Typography from '@material-ui/core/Typography';
import { makeStyles } from '@material-ui/core/styles';
import type {
  MeasureDefinition,
  MeasureResult,
  PillarView,
  SourceStatus,
  ValueOverview,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { useValueTranslation } from '../../translations';
import { useValueFormat } from './format';
import { measureTitle, SOURCE_NAME_KEYS } from './messageKeys';
import { SourceStateChip } from './SourceStateChip';

type MeasuresById = ReadonlyMap<string, MeasureDefinition>;

const useStyles = makeStyles(theme => ({
  content: { display: 'grid', rowGap: theme.spacing(1.5) },
  title: { fontWeight: 600, margin: 0 },
  scroll: { overflowX: 'auto' },
  headCell: { verticalAlign: 'bottom' },
  bodyCell: { verticalAlign: 'top' },
  state: {
    display: 'grid',
    justifyItems: 'start',
    rowGap: theme.spacing(0.5),
  },
  error: { wordBreak: 'break-word' },
}));

function measureResults(pillar: PillarView): MeasureResult[] {
  return pillar.state === 'connected'
    ? [pillar.headline, ...pillar.supporting, ...pillar.more]
    : pillar.measures;
}

function measuresById(overview: ValueOverview): MeasuresById {
  return new Map(
    overview.pillars
      .flatMap(measureResults)
      .map((item): [string, MeasureDefinition] => [
        item.measure.id,
        item.measure,
      ]),
  );
}

const SourceMeasures = ({
  ids,
  measures,
}: {
  ids: string[];
  measures: MeasuresById;
}) => {
  const t = useValueTranslation();
  if (ids.length === 0) {
    return <>{t('sources.empty')}</>;
  }
  return (
    <>
      {ids.map(id => {
        const measure = measures.get(id);
        return <div key={id}>{measure ? measureTitle(measure, t) : id}</div>;
      })}
    </>
  );
};

const SourceRow = ({
  source,
  measures,
}: {
  source: SourceStatus;
  measures: MeasuresById;
}) => {
  const classes = useStyles();
  const t = useValueTranslation();
  const fmt = useValueFormat();
  return (
    <TableRow>
      <TableCell className={classes.bodyCell}>
        {t(SOURCE_NAME_KEYS[source.id])}
      </TableCell>
      <TableCell className={classes.bodyCell}>
        <div className={classes.state}>
          <SourceStateChip state={source.state} />
          {source.state === 'failing' && source.lastError && (
            <Typography
              variant="caption"
              color="textSecondary"
              component="div"
              className={classes.error}
            >
              {source.lastError}
            </Typography>
          )}
        </div>
      </TableCell>
      <TableCell className={classes.bodyCell}>
        {source.lastSuccessAt
          ? fmt.dateTime(source.lastSuccessAt)
          : t('sources.empty')}
      </TableCell>
      <TableCell className={classes.bodyCell}>
        {source.coveredFrom ? fmt.day(source.coveredFrom) : t('sources.empty')}
      </TableCell>
      <TableCell className={classes.bodyCell}>
        <SourceMeasures ids={source.measureIds} measures={measures} />
      </TableCell>
    </TableRow>
  );
};

export const SourcesTable = ({ overview }: { overview: ValueOverview }) => {
  const classes = useStyles();
  const t = useValueTranslation();
  const measures = measuresById(overview);
  return (
    <Card variant="outlined">
      <CardContent className={classes.content}>
        <Typography
          variant="subtitle1"
          component="h3"
          className={classes.title}
        >
          {t('sources.title')}
        </Typography>
        <div className={classes.scroll}>
          <Table size="small" aria-label={t('sources.title')}>
            <TableHead>
              <TableRow>
                <TableCell className={classes.headCell}>
                  {t('sources.columns.source')}
                </TableCell>
                <TableCell className={classes.headCell}>
                  {t('sources.columns.state')}
                </TableCell>
                <TableCell className={classes.headCell}>
                  {t('sources.columns.lastSuccess')}
                </TableCell>
                <TableCell className={classes.headCell}>
                  {t('sources.columns.coveredFrom')}
                </TableCell>
                <TableCell className={classes.headCell}>
                  {t('sources.columns.measures')}
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {overview.collection.sources.map(source => (
                <SourceRow
                  key={source.id}
                  source={source}
                  measures={measures}
                />
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
};
