import Card from '@material-ui/core/Card';
import CardActionArea from '@material-ui/core/CardActionArea';
import CardContent from '@material-ui/core/CardContent';
import Typography from '@material-ui/core/Typography';
import { makeStyles } from '@material-ui/core/styles';
import type {
  MeasureCategory,
  MeasureResult,
  PillarView,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { useValueTranslation } from '../../translations';
import { ChangeLine } from './ChangeLine';
import { useValueFormat } from './format';
import { KindChip } from './KindChip';
import {
  PILLAR_KEYS,
  measureLabel,
  notConnectedText,
  pillarDefinition,
  type NotConnectedPillar,
} from './messageKeys';
import { Sparkline } from './Sparkline';

type ConnectedPillar = Extract<PillarView, { state: 'connected' }>;

const useStyles = makeStyles(theme => ({
  card: {
    gridRow: 'span 3',
    display: 'grid',
    gridTemplateRows: 'subgrid',
    height: '100%',
  },
  action: {
    gridRow: '1 / -1',
    display: 'grid',
    gridTemplateRows: 'subgrid',
    // ButtonBase centres its content by default; stretch keeps the card full size.
    alignItems: 'stretch',
    justifyContent: 'stretch',
  },
  selected: {
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: '2px',
  },
  content: {
    gridRow: '1 / -1',
    display: 'grid',
    gridTemplateRows: 'subgrid',
    rowGap: theme.spacing(1.5),
  },
  header: {
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(1),
  },
  body: {
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(1),
  },
  footer: {
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    gap: theme.spacing(1.5),
  },
  detail: {
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(1.5),
  },
  badge: {
    display: 'flex',
    alignSelf: 'flex-start',
  },
  value: { fontSize: '2rem', fontWeight: 600, lineHeight: 1.2 },
  placeholder: {
    fontSize: '1.25rem',
    fontWeight: 500,
    lineHeight: 1.3,
    color: theme.palette.text.secondary,
  },
  supporting: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gap: theme.spacing(1.5),
  },
  supportingValue: { fontWeight: 500 },
}));

const SupportingRow = ({ item }: { item: MeasureResult }) => {
  const classes = useStyles();
  const t = useValueTranslation();
  const fmt = useValueFormat();
  return (
    <div>
      <Typography className={classes.supportingValue}>
        {fmt.reading(item.period.reading, item.measure.unit)}
      </Typography>
      <Typography variant="caption" color="textSecondary">
        {measureLabel(item.measure, t)}
      </Typography>
    </div>
  );
};

const ConnectedParts = ({ pillar }: { pillar: ConnectedPillar }) => {
  const classes = useStyles();
  const t = useValueTranslation();
  const fmt = useValueFormat();
  const { headline } = pillar;
  const label = measureLabel(headline.measure, t);
  const hasValue = headline.period.reading.status === 'ok';
  return (
    <>
      <div className={classes.body}>
        <Typography className={hasValue ? classes.value : classes.placeholder}>
          {fmt.reading(headline.period.reading, headline.measure.unit)}
        </Typography>
        <Typography variant="body2">{label}</Typography>
        <ChangeLine
          comparison={headline.comparison}
          unit={headline.measure.unit}
        />
      </div>
      <div className={classes.footer}>
        <Sparkline
          buckets={headline.buckets}
          label={t('trend.sparkline', { measure: label })}
        />
        <div className={classes.detail}>
          {pillar.supporting.length > 0 && (
            <div className={classes.supporting}>
              {pillar.supporting.map((item, index) => (
                <SupportingRow key={index} item={item} />
              ))}
            </div>
          )}
          <div className={classes.badge}>
            <KindChip kind={headline.measure.kind} />
          </div>
        </div>
      </div>
    </>
  );
};

const NotConnectedParts = ({ pillar }: { pillar: NotConnectedPillar }) => {
  const classes = useStyles();
  const t = useValueTranslation();
  return (
    <>
      <div className={classes.body}>
        <Typography className={classes.placeholder}>
          {t('notConnected.value')}
        </Typography>
        <Typography variant="caption" color="textSecondary">
          {notConnectedText(pillar, t)}
        </Typography>
      </div>
      <div className={classes.footer} />
    </>
  );
};

export const PillarCard = ({
  pillar,
  selected,
  onSelect,
}: {
  pillar: PillarView;
  selected: boolean;
  onSelect: (category: MeasureCategory) => void;
}) => {
  const classes = useStyles();
  const t = useValueTranslation();
  const definition = pillarDefinition(pillar, t);
  return (
    <Card
      variant="outlined"
      className={
        selected ? `${classes.card} ${classes.selected}` : classes.card
      }
    >
      <CardActionArea
        className={classes.action}
        aria-pressed={selected}
        onClick={() => onSelect(pillar.pillar)}
      >
        <CardContent className={classes.content}>
          <div className={classes.header}>
            <Typography variant="overline" color="textSecondary">
              {t(PILLAR_KEYS[pillar.pillar].title)}
            </Typography>
            {definition && (
              <Typography variant="body2" color="textSecondary">
                {definition}
              </Typography>
            )}
          </div>
          {pillar.state === 'connected' ? (
            <ConnectedParts pillar={pillar} />
          ) : (
            <NotConnectedParts pillar={pillar} />
          )}
        </CardContent>
      </CardActionArea>
    </Card>
  );
};
