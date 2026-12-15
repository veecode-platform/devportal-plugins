import { makeStyles } from '@material-ui/core/styles';
import {
  MEASURE_CATEGORIES,
  type MeasureCategory,
  type PillarView,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { useValueTranslation } from '../../translations';
import { PillarCard } from './PillarCard';

const useStyles = makeStyles(theme => ({
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gridAutoRows: 'auto',
    gap: theme.spacing(2),
    // In MUI v4, down('sm') ends below md; below sm is down('xs').
    [theme.breakpoints.down('xs')]: {
      gridTemplateColumns: 'minmax(0, 1fr)',
    },
    [theme.breakpoints.up('lg')]: {
      gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
    },
  },
}));

export const PillarCards = ({
  pillars,
  selected,
  onSelect,
}: {
  pillars: PillarView[];
  selected: MeasureCategory;
  onSelect: (category: MeasureCategory) => void;
}) => {
  const classes = useStyles();
  const t = useValueTranslation();
  return (
    <div role="group" aria-label={t('pillars.label')} className={classes.grid}>
      {MEASURE_CATEGORIES.map(category => {
        const pillar = pillars.find(item => item.pillar === category);
        return pillar ? (
          <PillarCard
            key={category}
            pillar={pillar}
            selected={category === selected}
            onSelect={onSelect}
          />
        ) : null;
      })}
    </div>
  );
};
