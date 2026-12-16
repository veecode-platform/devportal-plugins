import Card from '@material-ui/core/Card';
import CardContent from '@material-ui/core/CardContent';
import Typography from '@material-ui/core/Typography';
import { makeStyles } from '@material-ui/core/styles';
import type {
  MeasureCategory,
  MeasureDefinition,
  PeriodAggregation,
  PillarView,
  ValueOverview,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { useValueTranslation } from '../../translations';
import { KindChip } from './KindChip';
import {
  SOURCE_NAME_KEYS,
  measureDescription,
  measureTitle,
  notConnectedText,
} from './messageKeys';

type RuleMeasureId = 'time-saved' | 'template-runs';

const useStyles = makeStyles(theme => ({
  card: { height: '100%' },
  cardTitle: { fontWeight: 600, margin: 0 },
  content: { display: 'flex', flexDirection: 'column', gap: theme.spacing(2) },
  blocks: { display: 'flex', flexDirection: 'column', gap: theme.spacing(2) },
  block: { display: 'flex', flexDirection: 'column', gap: theme.spacing(1) },
  blockHeader: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.spacing(1.5),
  },
  rules: {
    margin: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(1.5),
    '& dd': { margin: 0 },
  },
}));

const AGGREGATION_KEYS = {
  sum: 'how.aggregation.sum',
  avg: 'how.aggregation.avg',
  max: 'how.aggregation.max',
  last: 'how.aggregation.last',
  median: 'how.aggregation.median',
  distinct: 'how.aggregation.distinct',
} as const satisfies Record<PeriodAggregation, string>;

const RULE_KEYS = {
  'time-saved': {
    counts: 'how.timeSaved.counts',
    includes: 'how.timeSaved.includes',
    excludes: 'how.timeSaved.excludes',
    excludesNoGroups: 'how.timeSaved.excludesNoGroups',
    source: 'how.timeSaved.source',
  },
  'template-runs': {
    counts: 'how.templateRuns.counts',
    includes: 'how.templateRuns.includes',
    excludes: 'how.templateRuns.excludes',
    excludesNoGroups: 'how.templateRuns.excludesNoGroups',
    source: 'how.templateRuns.source',
  },
} as const;

function ruleMeasureId(measure: MeasureDefinition): RuleMeasureId | undefined {
  if (measure.origin !== 'builtin') {
    return undefined;
  }
  return measure.id === 'time-saved' || measure.id === 'template-runs'
    ? measure.id
    : undefined;
}

const Rule = ({ term, text }: { term: string; text: string }) => (
  <div>
    <Typography component="dt" variant="overline" color="textSecondary">
      {term}
    </Typography>
    <Typography component="dd" variant="body2">
      {text}
    </Typography>
  </div>
);

const RuleList = ({
  keys,
  excluded,
}: {
  keys: (typeof RULE_KEYS)[RuleMeasureId];
  excluded: string[];
}) => {
  const classes = useStyles();
  const t = useValueTranslation();
  const leftOut =
    excluded.length > 0
      ? t(keys.excludes, { groups: excluded.join(', ') })
      : t(keys.excludesNoGroups);
  return (
    <dl className={classes.rules}>
      <Rule term={t('how.counts')} text={t(keys.counts)} />
      <Rule term={t('how.included')} text={t(keys.includes)} />
      <Rule term={t('how.leftOut')} text={leftOut} />
      <Rule term={t('how.source')} text={t(keys.source)} />
    </dl>
  );
};

const MeasureBlock = ({
  measure,
  isHeadline,
  excluded,
}: {
  measure: MeasureDefinition;
  isHeadline: boolean;
  excluded: string[];
}) => {
  const classes = useStyles();
  const t = useValueTranslation();
  const ruleId = isHeadline ? ruleMeasureId(measure) : undefined;
  const description = measureDescription(measure, t);
  return (
    <section className={classes.block}>
      <div className={classes.blockHeader}>
        <Typography variant="subtitle1" component="h4">
          {measureTitle(measure, t)}
        </Typography>
        <KindChip kind={measure.kind} />
      </div>
      {ruleId ? (
        <RuleList keys={RULE_KEYS[ruleId]} excluded={excluded} />
      ) : (
        description && <Typography variant="body2">{description}</Typography>
      )}
      {measure.origin === 'configured' && (
        <Typography variant="caption" color="textSecondary">
          {t('how.configuredSource', {
            source: t(SOURCE_NAME_KEYS[measure.source]),
            aggregation: t(AGGREGATION_KEYS[measure.aggregation]),
          })}
        </Typography>
      )}
    </section>
  );
};

const ConnectedHow = ({
  pillar,
  excluded,
}: {
  pillar: Extract<PillarView, { state: 'connected' }>;
  excluded: string[];
}) => {
  const classes = useStyles();
  const items = [pillar.headline, ...pillar.supporting, ...pillar.more];
  return (
    <div className={classes.blocks}>
      {items.map((item, index) => (
        <MeasureBlock
          key={index}
          measure={item.measure}
          isHeadline={index === 0}
          excluded={excluded}
        />
      ))}
    </div>
  );
};

export const HowCalculated = ({
  overview,
  selected,
}: {
  overview: ValueOverview;
  selected: MeasureCategory;
}) => {
  const classes = useStyles();
  const t = useValueTranslation();
  const pillar = overview.pillars.find(item => item.pillar === selected);
  if (!pillar) {
    return null;
  }
  const excluded = [
    ...overview.rules.excludedGroups,
    ...overview.rules.excludedUsers,
  ];
  return (
    <Card variant="outlined" className={classes.card}>
      <CardContent className={classes.content}>
        <Typography
          variant="subtitle1"
          component="h3"
          className={classes.cardTitle}
        >
          {t('how.title')}
        </Typography>
        {pillar.state === 'connected' ? (
          <ConnectedHow pillar={pillar} excluded={excluded} />
        ) : (
          <Typography variant="body2" color="textSecondary">
            {notConnectedText(pillar, t)}
          </Typography>
        )}
      </CardContent>
    </Card>
  );
};
