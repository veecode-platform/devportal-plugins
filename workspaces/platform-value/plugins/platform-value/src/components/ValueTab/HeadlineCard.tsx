import {
  Card,
  CardActionArea,
  CardContent,
  Typography,
} from '@material-ui/core';
import { makeStyles } from '@material-ui/core/styles';
import type {
  MeasureCategory,
  MeasureSummary,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { assertNever } from './exhaustive';
import { readingValueText } from './format';
import { CATEGORY_LABELS } from './labels';
import { KindChip } from './KindChip';

const useStyles = makeStyles({
  value: { fontSize: '2rem', fontWeight: 600, lineHeight: 1.2 },
  content: { display: 'flex', flexDirection: 'column', gap: 8 },
});

function measureNote(measure: MeasureSummary): string | undefined {
  switch (measure.reading.status) {
    case 'ok':
      return measure.daysWithData < measure.daysInPeriod
        ? `${measure.daysWithData} of ${measure.daysInPeriod} days with data`
        : undefined;
    case 'no-data':
      return measure.reading.reason;
    case 'error':
      return measure.reading.message;
    default:
      return assertNever(measure.reading);
  }
}

const MeasureFace = ({ measure }: { measure: MeasureSummary }) => {
  const classes = useStyles();
  const note = measureNote(measure);
  return (
    <>
      <Typography className={classes.value}>
        {readingValueText(measure.reading, measure.unit)}
      </Typography>
      <div>
        <KindChip kind={measure.kind} />
      </div>
      <Typography variant="body1">{measure.title}</Typography>
      {note && (
        <Typography variant="body2" color="textSecondary">
          {note}
        </Typography>
      )}
    </>
  );
};

export const HeadlineCard = ({
  category,
  measure,
  onOpen,
}: {
  category: MeasureCategory;
  measure?: MeasureSummary;
  onOpen: (measure: MeasureSummary) => void;
}) => {
  const classes = useStyles();
  const body = (
    <CardContent className={classes.content}>
      <Typography variant="overline" color="textSecondary">
        {CATEGORY_LABELS[category]}
      </Typography>
      {measure ? (
        <MeasureFace measure={measure} />
      ) : (
        <>
          <Typography className={classes.value}>Not configured</Typography>
          <Typography variant="body2" color="textSecondary">
            Add a measure of this category in platformValue.measures.
          </Typography>
        </>
      )}
    </CardContent>
  );

  return (
    <Card variant="outlined">
      {measure ? (
        <CardActionArea onClick={() => onOpen(measure)}>{body}</CardActionArea>
      ) : (
        body
      )}
    </Card>
  );
};
