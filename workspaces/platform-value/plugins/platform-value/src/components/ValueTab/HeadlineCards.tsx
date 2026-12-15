import { makeStyles } from '@material-ui/core/styles';
import {
  MEASURE_CATEGORIES,
  type MeasureCategory,
  type MeasureSummary,
  type ValueSummary,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { HeadlineCard } from './HeadlineCard';

// A CSS grid, not MUI Grid: MUI Grid's spacing breaks inside DevPortal.
const useStyles = makeStyles({
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
    gap: 16,
    marginBottom: 24,
  },
});

function headlineMeasure(
  summary: ValueSummary,
  category: MeasureCategory,
): MeasureSummary | undefined {
  const id = summary.headlines[category];
  return id === undefined
    ? undefined
    : summary.measures.find(measure => measure.id === id);
}

export const HeadlineCards = ({
  summary,
  onOpen,
}: {
  summary: ValueSummary;
  onOpen: (measure: MeasureSummary) => void;
}) => {
  const classes = useStyles();
  return (
    <div className={classes.grid}>
      {MEASURE_CATEGORIES.map(category => (
        <HeadlineCard
          key={category}
          category={category}
          measure={headlineMeasure(summary, category)}
          onOpen={onOpen}
        />
      ))}
    </div>
  );
};
