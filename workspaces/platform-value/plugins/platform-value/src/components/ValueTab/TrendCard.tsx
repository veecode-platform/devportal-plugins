import { useState } from 'react';
import Button from '@material-ui/core/Button';
import Card from '@material-ui/core/Card';
import CardContent from '@material-ui/core/CardContent';
import Tab from '@material-ui/core/Tab';
import Table from '@material-ui/core/Table';
import TableBody from '@material-ui/core/TableBody';
import TableCell from '@material-ui/core/TableCell';
import TableHead from '@material-ui/core/TableHead';
import TableRow from '@material-ui/core/TableRow';
import Tabs from '@material-ui/core/Tabs';
import Tooltip from '@material-ui/core/Tooltip';
import Typography from '@material-ui/core/Typography';
import { makeStyles, useTheme } from '@material-ui/core/styles';
import useMeasure from 'react-use/esm/useMeasure';
import {
  MEASURE_CATEGORIES,
  type Bucket,
  type MeasureCategory,
  type MeasureUnit,
  type PillarView,
  type ValueOverview,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { useValueTranslation, type ValueTranslate } from '../../translations';
import { useValueFormat, type ValueFormat } from './format';
import {
  measureTitle,
  PILLAR_KEYS,
  notConnectedText,
  type NotConnectedPillar,
} from './messageKeys';
import { niceScale } from './trendScale';

type ConnectedPillar = Extract<PillarView, { state: 'connected' }>;

const DEFAULT_WIDTH = 640;
const MIN_WIDTH = 240;
const PLOT_TOP = 8;
const LABEL_ROW = 24;
const MIN_CHART_HEIGHT = PLOT_TOP + 160 + LABEL_ROW;
const MAX_CHART_HEIGHT = PLOT_TOP + 360 + LABEL_ROW;
const AXIS_GAP = 8;
const RIGHT_PAD = 8;
const MAX_BAR_WIDTH = 32;
const BAR_SHARE = 0.6;
const CHAR_WIDTH = 6;
const PARTIAL_FILL_OPACITY = 0.3;
const PARTIAL_DASH = '4 3';
const NOTE_SEPARATOR = '. ';

const useStyles = makeStyles(theme => ({
  card: {
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
  },
  content: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(1.5),
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: theme.spacing(1),
  },
  cardTitle: { fontWeight: 600, margin: 0 },
  // The DevPortal theme pads the tab strip by 24 px; the first label and the
  // divider line start at the card content's left edge instead.
  tabs: { padding: 0, margin: 0 },
  tab: {
    minWidth: 0,
    padding: theme.spacing(0.75, 1.5),
    '&:first-child': { paddingLeft: 0 },
  },
  headCell: { verticalAlign: 'bottom' },
  numericHead: { verticalAlign: 'bottom', whiteSpace: 'nowrap' },
  chart: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(1),
  },
  // The plot takes the height the card has left beside the How it is
  // calculated card. The svg is positioned so it never adds to that height,
  // or the row would only ever grow.
  plot: { position: 'relative', flex: 1, minHeight: MIN_CHART_HEIGHT },
  svg: { position: 'absolute', top: 0, left: 0, width: '100%' },
}));

function pillarView(
  overview: ValueOverview,
  pillar: MeasureCategory,
): PillarView {
  const view = overview.pillars.find(item => item.pillar === pillar);
  if (view === undefined) {
    throw new Error(`The overview has no ${pillar} pillar`);
  }
  return view;
}

function periodText(
  bucket: Bucket,
  fmt: ValueFormat,
  t: ValueTranslate,
): string {
  return bucket.from === bucket.to
    ? fmt.day(bucket.from)
    : t('format.range', { from: fmt.day(bucket.from), to: fmt.day(bucket.to) });
}

function bucketNotes(bucket: Bucket, t: ValueTranslate): string[] {
  const notes: string[] = [];
  if (bucket.clipped) {
    notes.push(t('trend.bucketClipped'));
  }
  if (bucket.inProgress) {
    notes.push(t('trend.bucketInProgress'));
  }
  if (bucket.collectedDays < bucket.days) {
    notes.push(
      t('trend.bucketGaps', {
        collected: String(bucket.collectedDays),
        days: String(bucket.days),
      }),
    );
  }
  return notes;
}

function fits(text: string, slot: number): boolean {
  return text.length * CHAR_WIDTH <= slot;
}

const NotConnectedTrend = ({ view }: { view: NotConnectedPillar }) => {
  const t = useValueTranslation();
  return (
    <>
      <Typography variant="body1">{t('notConnected.value')}</Typography>
      <Typography variant="body2" color="textSecondary">
        {notConnectedText(view, t)}
      </Typography>
    </>
  );
};

const BucketTable = ({
  title,
  buckets,
  unit,
}: {
  title: string;
  buckets: readonly Bucket[];
  unit: MeasureUnit;
}) => {
  const classes = useStyles();
  const t = useValueTranslation();
  const fmt = useValueFormat();
  return (
    <Table size="small" aria-label={title}>
      <TableHead>
        <TableRow>
          <TableCell className={classes.headCell}>
            {t('trend.columns.period')}
          </TableCell>
          <TableCell align="right" className={classes.numericHead}>
            {t('trend.columns.value')}
          </TableCell>
          <TableCell className={classes.headCell}>
            {t('trend.columns.note')}
          </TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {buckets.map(bucket => {
          const notes = bucketNotes(bucket, t);
          return (
            <TableRow key={bucket.from}>
              <TableCell>{periodText(bucket, fmt, t)}</TableCell>
              <TableCell align="right">
                {fmt.reading(bucket.reading, unit)}
              </TableCell>
              <TableCell>
                {notes.length > 0
                  ? notes.join(NOTE_SEPARATOR)
                  : t('sources.empty')}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
};

const BucketChart = ({
  title,
  buckets,
  unit,
  legend,
}: {
  title: string;
  buckets: readonly Bucket[];
  unit: MeasureUnit;
  legend: string;
}) => {
  const classes = useStyles();
  const t = useValueTranslation();
  const fmt = useValueFormat();
  const theme = useTheme();
  const [chartRef, measured] = useMeasure<HTMLDivElement>();

  const width =
    measured.width > 0 ? Math.max(measured.width, MIN_WIDTH) : DEFAULT_WIDTH;
  const height = Math.min(
    Math.max(measured.height, MIN_CHART_HEIGHT),
    MAX_CHART_HEIGHT,
  );
  const plotBottom = height - LABEL_ROW;
  const plotHeight = plotBottom - PLOT_TOP;

  const values = buckets.flatMap(bucket =>
    bucket.reading.status === 'ok' ? [bucket.reading.value] : [],
  );
  const scale = niceScale(Math.max(0, ...values), {
    integer: unit === 'count' || unit === 'people',
  });
  const tickLabels = scale.ticks.map(tick => fmt.quantity(tick, unit));
  const labelWidth =
    Math.max(0, ...tickLabels.map(label => label.length)) * CHAR_WIDTH;
  const plotLeft = labelWidth + AXIS_GAP;
  const plotRight = width - RIGHT_PAD;
  const slot = (plotRight - plotLeft) / Math.max(buckets.length, 1);
  const barWidth = Math.min(slot * BAR_SHARE, MAX_BAR_WIDTH);
  const yOf = (value: number) =>
    PLOT_TOP + plotHeight * (1 - value / scale.max);

  const dateLabels = buckets.map(bucket => fmt.day(bucket.from));
  const longestDate = Math.max(0, ...dateLabels.map(label => label.length));
  const dateStride = Math.max(1, Math.ceil((longestDate * CHAR_WIDTH) / slot));

  const primary = theme.palette.primary.main;
  const muted = theme.palette.text.disabled;
  const secondary = theme.palette.text.secondary;

  return (
    <div className={classes.chart}>
      <div ref={chartRef} className={classes.plot}>
        <svg
          className={classes.svg}
          role="group"
          aria-label={title}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
        >
          <g aria-hidden="true">
            {scale.ticks.map((tick, index) => (
              <g key={tick}>
                <line
                  x1={plotLeft}
                  x2={plotRight}
                  y1={yOf(tick)}
                  y2={yOf(tick)}
                  stroke={theme.palette.divider}
                />
                <text
                  x={plotLeft - AXIS_GAP}
                  y={yOf(tick)}
                  textAnchor="end"
                  dominantBaseline="middle"
                  fontSize={11}
                  fill={secondary}
                >
                  {tickLabels[index]}
                </text>
              </g>
            ))}
            {buckets.map((bucket, index) => {
              const centre = plotLeft + index * slot + slot / 2;
              if (bucket.reading.status !== 'ok') {
                const label = fmt.reading(bucket.reading, unit);
                return fits(label, slot) ? (
                  <text
                    key={bucket.from}
                    x={centre}
                    y={plotBottom - 6}
                    textAnchor="middle"
                    fontSize={11}
                    fill={muted}
                  >
                    {label}
                  </text>
                ) : null;
              }
              const { value } = bucket.reading;
              const partial = bucket.state === 'partial';
              const bar = (
                <rect
                  key={`bar-${bucket.from}`}
                  data-testid="trend-bar"
                  data-state={bucket.state}
                  x={centre - barWidth / 2}
                  y={yOf(value)}
                  width={barWidth}
                  height={plotBottom - yOf(value)}
                  fill={primary}
                  fillOpacity={partial ? PARTIAL_FILL_OPACITY : 1}
                  stroke={partial ? primary : undefined}
                  strokeDasharray={partial ? PARTIAL_DASH : undefined}
                />
              );
              if (value !== 0) {
                return bar;
              }
              const zero = fmt.quantity(0, unit);
              return (
                <g key={bucket.from}>
                  {bar}
                  {fits(zero, slot) && (
                    <text
                      x={centre}
                      y={plotBottom - 6}
                      textAnchor="middle"
                      fontSize={11}
                      fill={secondary}
                    >
                      {zero}
                    </text>
                  )}
                </g>
              );
            })}
            {dateLabels.map((label, index) =>
              index % dateStride === 0 ? (
                <text
                  key={`date-${buckets[index].from}`}
                  x={plotLeft + index * slot + slot / 2}
                  y={plotBottom + 16}
                  textAnchor="middle"
                  fontSize={11}
                  fill={secondary}
                >
                  {label}
                </text>
              ) : null,
            )}
          </g>
          {buckets.map((bucket, index) => {
            const lines = [
              periodText(bucket, fmt, t),
              fmt.reading(bucket.reading, unit),
              ...bucketNotes(bucket, t),
            ];
            return (
              <Tooltip
                key={bucket.from}
                title={
                  <>
                    {lines.map(line => (
                      <span key={line} style={{ display: 'block' }}>
                        {line}
                      </span>
                    ))}
                  </>
                }
              >
                <rect
                  x={plotLeft + index * slot}
                  y={PLOT_TOP}
                  width={slot}
                  height={plotHeight}
                  fill="transparent"
                  tabIndex={0}
                  role="img"
                  aria-label={lines.join(NOTE_SEPARATOR)}
                />
              </Tooltip>
            );
          })}
        </svg>
      </div>
      <Typography variant="caption" color="textSecondary" component="p">
        {legend}
      </Typography>
    </div>
  );
};

const ConnectedTrend = ({
  view,
  granularity,
  asTable,
  onToggle,
}: {
  view: ConnectedPillar;
  granularity: ValueOverview['granularity'];
  asTable: boolean;
  onToggle: () => void;
}) => {
  const classes = useStyles();
  const t = useValueTranslation();
  const { headline } = view;
  const title = t(
    granularity === 'day' ? 'trend.titlePerDay' : 'trend.titlePerWeek',
    { measure: measureTitle(headline.measure, t) },
  );
  return (
    <>
      <div className={classes.header}>
        <Typography
          variant="subtitle1"
          component="h3"
          className={classes.cardTitle}
        >
          {title}
        </Typography>
        <Button color="primary" size="small" onClick={onToggle}>
          {t(asTable ? 'trend.showChart' : 'trend.showTable')}
        </Button>
      </div>
      {asTable ? (
        <BucketTable
          title={title}
          buckets={headline.buckets}
          unit={headline.measure.unit}
        />
      ) : (
        <BucketChart
          title={title}
          buckets={headline.buckets}
          unit={headline.measure.unit}
          legend={t(
            granularity === 'day' ? 'trend.legendDay' : 'trend.legendWeek',
          )}
        />
      )}
    </>
  );
};

export const TrendCard = ({
  overview,
  selected,
  onSelect,
}: {
  overview: ValueOverview;
  selected: MeasureCategory;
  onSelect: (pillar: MeasureCategory) => void;
}) => {
  const t = useValueTranslation();
  const [asTable, setAsTable] = useState(false);
  const view = pillarView(overview, selected);
  const classes = useStyles();
  return (
    <Card variant="outlined" className={classes.card}>
      <CardContent className={classes.content}>
        <Tabs
          className={classes.tabs}
          aria-label={t('pillars.label')}
          value={selected}
          onChange={(_event, pillar: MeasureCategory) => onSelect(pillar)}
          indicatorColor="primary"
          textColor="primary"
        >
          {MEASURE_CATEGORIES.map(pillar => (
            <Tab
              key={pillar}
              className={classes.tab}
              value={pillar}
              label={t(PILLAR_KEYS[pillar].title)}
            />
          ))}
        </Tabs>
        {view.state === 'connected' ? (
          <ConnectedTrend
            view={view}
            granularity={overview.granularity}
            asTable={asTable}
            onToggle={() => setAsTable(current => !current)}
          />
        ) : (
          <NotConnectedTrend view={view} />
        )}
      </CardContent>
    </Card>
  );
};
