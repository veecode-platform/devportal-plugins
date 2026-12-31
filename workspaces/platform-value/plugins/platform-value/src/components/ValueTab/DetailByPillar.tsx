import type { CSSProperties } from 'react';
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
  BuiltinMeasureId,
  MeasureDefinition,
  MeasureReading,
  MeasureResult,
  PillarView,
  TemplateRow,
  ValueOverview,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { useValueTranslation } from '../../translations';
import { useValueFormat } from './format';
import { KindChip } from './KindChip';
import {
  PILLAR_KEYS,
  SOURCE_NAME_KEYS,
  estimateSourceText,
  measureTitle,
  notConnectedText,
  type NotConnectedPillar,
} from './messageKeys';

type ConnectedPillar = Extract<PillarView, { state: 'connected' }>;

const ROW_UNITS = {
  'time-saved': 'hours',
  'template-runs': 'count',
  'run-duration': 'minutes',
} as const;

const useStyles = makeStyles(theme => ({
  heading: { margin: 0 },
  subtitle: { marginTop: theme.spacing(1) },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr)',
    gap: theme.spacing(3),
    marginTop: theme.spacing(2),
    '@media (min-width: 1600px)': {
      gridTemplateColumns: 'repeat(var(--narrow-cards), minmax(0, 1fr))',
    },
  },
  card: { height: '100%' },
  cardTitle: { fontWeight: 600, margin: 0 },
  block: {
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(1.5),
  },
  wide: { gridColumn: '1 / -1' },
  scroll: { overflowX: 'auto' },
  tableHead: { '& th': { verticalAlign: 'bottom' } },
  numeric: { whiteSpace: 'nowrap' },
  estimateSource: { minWidth: 240 },
  // MUI sets the font weight on each cell, so the weight goes on the cells too.
  total: {
    '& > td': {
      fontWeight: 600,
      borderTop: `1px solid ${theme.palette.divider}`,
    },
  },
  notConnected: {
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(0.5),
    padding: theme.spacing(1.5, 2),
    border: `1px dashed ${theme.palette.divider}`,
    borderRadius: theme.shape.borderRadius,
  },
  notConnectedTitle: {
    fontWeight: 500,
    color: theme.palette.text.secondary,
  },
}));

function builtinId(measure: MeasureDefinition): BuiltinMeasureId | undefined {
  return measure.origin === 'builtin' ? measure.id : undefined;
}

const QUEUE_TABLE_MEDIAN: BuiltinMeasureId = 'run-duration';

function findBuiltin(
  results: MeasureResult[],
  id: BuiltinMeasureId,
): MeasureResult | undefined {
  return results.find(item => builtinId(item.measure) === id);
}

function rowName(row: TemplateRow): string {
  return row.title ?? row.templateRef;
}

function byReadingDesc(read: (row: TemplateRow) => MeasureReading) {
  return (a: TemplateRow, b: TemplateRow): number => {
    const readA = read(a);
    const readB = read(b);
    if (readA.status === 'ok' && readB.status === 'ok') {
      return readB.value - readA.value || rowName(a).localeCompare(rowName(b));
    }
    if (readA.status === 'ok') return -1;
    if (readB.status === 'ok') return 1;
    return rowName(a).localeCompare(rowName(b));
  };
}

function runsWithEstimate(row: TemplateRow): MeasureReading {
  const runs = row.values['template-runs'];
  const withoutEstimate = row.values['runs-without-estimate'];
  if (runs.status === 'ok' && withoutEstimate.status === 'ok') {
    return { status: 'ok', value: runs.value - withoutEstimate.value };
  }
  return runs.status === 'ok' ? withoutEstimate : runs;
}

const NoTemplates = () => {
  const t = useValueTranslation();
  return (
    <Typography variant="body2" color="textSecondary">
      {t('detail.noTemplates')}
    </Typography>
  );
};

const TimeSavedTable = ({
  pillar,
  templates,
}: {
  pillar: ConnectedPillar;
  templates: TemplateRow[];
}) => {
  const classes = useStyles();
  const t = useValueTranslation();
  const fmt = useValueFormat();
  if (templates.length === 0) {
    return <NoTemplates />;
  }
  const rows = [...templates].sort(
    byReadingDesc(row => row.values['time-saved']),
  );
  const { headline } = pillar;
  return (
    <div className={classes.scroll}>
      <Table size="small" aria-label={t(PILLAR_KEYS['time-saved'].title)}>
        <TableHead className={classes.tableHead}>
          <TableRow>
            <TableCell>{t('detail.columns.template')}</TableCell>
            <TableCell align="right" className={classes.numeric}>
              {t('detail.columns.estimatePerRun')}
            </TableCell>
            <TableCell className={classes.estimateSource}>
              {t('detail.columns.estimateSource')}
            </TableCell>
            <TableCell align="right" className={classes.numeric}>
              {t('detail.columns.runs')}
            </TableCell>
            <TableCell align="right" className={classes.numeric}>
              {t('detail.columns.runsWithEstimate')}
            </TableCell>
            <TableCell align="right" className={classes.numeric}>
              {t('detail.columns.hours')}
            </TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(row => (
            <TableRow key={row.templateRef}>
              <TableCell>{rowName(row)}</TableCell>
              <TableCell align="right" className={classes.numeric}>
                {row.estimateHours === undefined
                  ? t('noData.noEstimate')
                  : fmt.quantity(row.estimateHours, ROW_UNITS['time-saved'])}
              </TableCell>
              <TableCell className={classes.estimateSource}>
                {estimateSourceText(row.estimateSource, t)}
              </TableCell>
              <TableCell align="right" className={classes.numeric}>
                {fmt.reading(
                  row.values['template-runs'],
                  ROW_UNITS['template-runs'],
                )}
              </TableCell>
              <TableCell align="right" className={classes.numeric}>
                {fmt.reading(runsWithEstimate(row), ROW_UNITS['template-runs'])}
              </TableCell>
              <TableCell align="right" className={classes.numeric}>
                {fmt.reading(row.values['time-saved'], ROW_UNITS['time-saved'])}
              </TableCell>
            </TableRow>
          ))}
          <TableRow className={classes.total}>
            <TableCell>{t('detail.total')}</TableCell>
            <TableCell colSpan={4} />
            <TableCell align="right" className={classes.numeric}>
              {fmt.reading(headline.period.reading, headline.measure.unit)}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
};

const QueueTable = ({
  pillar,
  templates,
}: {
  pillar: ConnectedPillar;
  templates: TemplateRow[];
}) => {
  const classes = useStyles();
  const t = useValueTranslation();
  const fmt = useValueFormat();
  if (templates.length === 0) {
    return <NoTemplates />;
  }
  const rows = [...templates].sort(
    byReadingDesc(row => row.values['template-runs']),
  );
  const { headline } = pillar;
  const median = findBuiltin(
    [...pillar.supporting, ...pillar.more],
    QUEUE_TABLE_MEDIAN,
  );
  return (
    <div className={classes.scroll}>
      <Table size="small" aria-label={t(PILLAR_KEYS['queue-avoided'].title)}>
        <TableHead className={classes.tableHead}>
          <TableRow>
            <TableCell>{t('detail.columns.template')}</TableCell>
            <TableCell align="right" className={classes.numeric}>
              {t('detail.columns.runs')}
            </TableCell>
            <TableCell align="right" className={classes.numeric}>
              {t('detail.columns.medianToReady')}
            </TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(row => (
            <TableRow key={row.templateRef}>
              <TableCell>{rowName(row)}</TableCell>
              <TableCell align="right" className={classes.numeric}>
                {fmt.reading(
                  row.values['template-runs'],
                  ROW_UNITS['template-runs'],
                )}
              </TableCell>
              <TableCell align="right" className={classes.numeric}>
                {fmt.reading(
                  row.values['run-duration'],
                  ROW_UNITS['run-duration'],
                )}
              </TableCell>
            </TableRow>
          ))}
          <TableRow className={classes.total}>
            <TableCell>{t('detail.total')}</TableCell>
            <TableCell align="right" className={classes.numeric}>
              {fmt.reading(headline.period.reading, headline.measure.unit)}
            </TableCell>
            <TableCell align="right" className={classes.numeric}>
              {median
                ? fmt.reading(median.period.reading, median.measure.unit)
                : t('sources.empty')}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
};

const MeasuresTable = ({
  label,
  rows,
}: {
  label: string;
  rows: readonly MeasureResult[];
}) => {
  const classes = useStyles();
  const t = useValueTranslation();
  const fmt = useValueFormat();
  return (
    <div className={classes.scroll}>
      <Table size="small" aria-label={label}>
        <TableHead className={classes.tableHead}>
          <TableRow>
            <TableCell>{t('detail.columns.measure')}</TableCell>
            <TableCell align="right" className={classes.numeric}>
              {t('detail.columns.value')}
            </TableCell>
            <TableCell>{t('detail.columns.type')}</TableCell>
            <TableCell>{t('detail.columns.source')}</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(item => (
            <TableRow key={`${item.measure.origin}:${item.measure.id}`}>
              <TableCell>{measureTitle(item.measure, t)}</TableCell>
              <TableCell align="right" className={classes.numeric}>
                {fmt.reading(item.period.reading, item.measure.unit)}
              </TableCell>
              <TableCell>
                <KindChip kind={item.measure.kind} />
              </TableCell>
              <TableCell>{t(SOURCE_NAME_KEYS[item.measure.source])}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};

const NotConnectedBox = ({ pillar }: { pillar: NotConnectedPillar }) => {
  const classes = useStyles();
  const t = useValueTranslation();
  return (
    <div className={classes.notConnected}>
      <Typography variant="body2" className={classes.notConnectedTitle}>
        {t('notConnected.value')}
      </Typography>
      <Typography variant="caption" color="textSecondary">
        {notConnectedText(pillar, t)}
      </Typography>
    </div>
  );
};

const ConnectedDetail = ({
  pillar,
  templates,
}: {
  pillar: ConnectedPillar;
  templates: TemplateRow[];
}) => {
  const t = useValueTranslation();
  const pillarTitle = t(PILLAR_KEYS[pillar.pillar].title);
  const headline = builtinId(pillar.headline.measure);
  if (headline !== 'time-saved' && headline !== 'template-runs') {
    return (
      <MeasuresTable
        label={pillarTitle}
        rows={[pillar.headline, ...pillar.supporting, ...pillar.more]}
      />
    );
  }
  const others =
    headline === 'template-runs'
      ? pillar.more.filter(
          item => builtinId(item.measure) !== QUEUE_TABLE_MEDIAN,
        )
      : pillar.more;
  return (
    <>
      {headline === 'time-saved' ? (
        <TimeSavedTable pillar={pillar} templates={templates} />
      ) : (
        <QueueTable pillar={pillar} templates={templates} />
      )}
      {others.length > 0 && (
        <>
          <Typography variant="subtitle2" component="h4">
            {t('detail.otherMeasures')}
          </Typography>
          <MeasuresTable
            label={t('detail.otherMeasuresLabel', { pillar: pillarTitle })}
            rows={others}
          />
        </>
      )}
    </>
  );
};

function spansRow(pillar: PillarView): boolean {
  return (
    pillar.state === 'connected' &&
    builtinId(pillar.headline.measure) === 'time-saved'
  );
}

const PillarDetail = ({
  pillar,
  templates,
}: {
  pillar: PillarView;
  templates: TemplateRow[];
}) => {
  const classes = useStyles();
  const t = useValueTranslation();
  const wide = spansRow(pillar);
  return (
    <Card
      variant="outlined"
      className={wide ? `${classes.card} ${classes.wide}` : classes.card}
    >
      <CardContent className={classes.block}>
        <Typography
          variant="subtitle1"
          component="h3"
          className={classes.cardTitle}
        >
          {t(PILLAR_KEYS[pillar.pillar].title)}
        </Typography>
        {pillar.state === 'not-connected' ? (
          <NotConnectedBox pillar={pillar} />
        ) : (
          <ConnectedDetail pillar={pillar} templates={templates} />
        )}
      </CardContent>
    </Card>
  );
};

export const DetailByPillar = ({ overview }: { overview: ValueOverview }) => {
  const classes = useStyles();
  const t = useValueTranslation();
  const narrowCards = Math.max(
    1,
    overview.pillars.filter(pillar => !spansRow(pillar)).length,
  );
  return (
    <section>
      <Typography variant="h6" component="h2" className={classes.heading}>
        {t('detail.title')}
      </Typography>
      <Typography
        variant="body2"
        color="textSecondary"
        className={classes.subtitle}
      >
        {t('detail.subtitle')}
      </Typography>
      <div
        className={classes.grid}
        style={{ '--narrow-cards': narrowCards } as CSSProperties}
      >
        {overview.pillars.map(pillar => (
          <PillarDetail
            key={pillar.pillar}
            pillar={pillar}
            templates={overview.templates}
          />
        ))}
      </div>
    </section>
  );
};
