import { FC, ReactNode } from 'react';
import Card from '@material-ui/core/Card';
import Typography from '@material-ui/core/Typography';
import { Theme, makeStyles } from '@material-ui/core/styles';
import Skeleton from '@material-ui/lab/Skeleton';

const GAP = 16;
const ROW = 96;
const SIZE_ROWS = { small: 2, medium: 3, large: 4, tall: 6 } as const;

export type CardSize = keyof typeof SIZE_ROWS;

function heightOf(size: CardSize): number {
  const rows = SIZE_ROWS[size];
  return rows * ROW + (rows - 1) * GAP;
}

/** Every list of the toolbar has this width, whatever it shows. */
export const CONTROL_WIDTH = 310;

// Below this window width the three columns are too narrow for the figures.
const ONE_COLUMN_BELOW = 1100;

const useStyles = makeStyles(
  (theme: Theme) => {
    const oneColumn = theme.breakpoints.down(ONE_COLUMN_BELOW);
    const span = (columns: number) => ({
      gridColumn: `span ${columns}`,
      [oneColumn]: { gridColumn: 'auto' },
    });
    const size = (name: CardSize) => ({
      gridRow: `span ${SIZE_ROWS[name]}`,
      minHeight: heightOf(name),
      [oneColumn]: { gridRow: 'auto' },
    });
    return {
      toolbar: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap' as const,
        gap: 12,
        minHeight: 40,
        marginBottom: GAP,
      },
      grid: {
        display: 'grid',
        gap: GAP,
        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
        gridAutoRows: `minmax(${ROW}px, auto)`,
        [oneColumn]: {
          gridTemplateColumns: 'minmax(0, 1fr)',
          gridAutoRows: 'auto',
        },
      },
      span1: span(1),
      span2: span(2),
      span3: span(3),
      small: size('small'),
      medium: size('medium'),
      large: size('large'),
      tall: size('tall'),
      card: {
        display: 'flex',
        flexDirection: 'column' as const,
        boxSizing: 'border-box' as const,
        minWidth: 0,
        margin: 0,
        padding: GAP,
      },
      head: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        minHeight: 40,
        marginBottom: 4,
      },
      title: { minWidth: 0, fontWeight: 600 },
      action: { flexShrink: 0 },
      chart: {
        flex: '1 1 auto',
        minHeight: 160,
        position: 'relative' as const,
      },
      chartInner: { position: 'absolute' as const, inset: 0 },
      scroll: { overflowX: 'auto' as const },
    };
  },
  { name: 'CostInsightsGrid' },
);

/** The row over the cards. It has one height on every tab, so the cards start at the same place. */
export const CostToolbar: FC<{ children: ReactNode }> = ({ children }) => (
  <div className={useStyles().toolbar}>{children}</div>
);

/**
 * Three equal columns with one gap. A card takes one, two or three of them and
 * one of four heights. A card whose content is taller stretches its whole row,
 * so cards side by side always end together.
 */
export const CostGrid: FC<{ children: ReactNode }> = ({ children }) => (
  <div className={useStyles().grid}>{children}</div>
);

export const CostCard: FC<{
  title: ReactNode;
  action?: ReactNode;
  span?: 1 | 2 | 3;
  size?: CardSize;
  children: ReactNode;
}> = ({ title, action, span = 1, size = 'small', children }) => {
  const classes = useStyles();
  return (
    <Card
      variant="outlined"
      component="section"
      className={[classes.card, classes[`span${span}`], classes[size]].join(
        ' ',
      )}
    >
      <div className={classes.head}>
        <Typography
          variant="subtitle1"
          component="h2"
          noWrap
          className={classes.title}
        >
          {title}
        </Typography>
        {action && <div className={classes.action}>{action}</div>}
      </div>
      {children}
    </Card>
  );
};

/** Fills the height its card has left. The chart sizes to it, never the other way round. */
export const ChartArea: FC<{ label: string; children: ReactNode }> = ({
  label,
  children,
}) => {
  const classes = useStyles();
  return (
    <div className={classes.chart} role="img" aria-label={label}>
      <div className={classes.chartInner}>{children}</div>
    </div>
  );
};

/** A wide table scrolls inside its card instead of widening the page. */
export const ScrollArea: FC<{ children: ReactNode }> = ({ children }) => (
  <div className={useStyles().scroll}>{children}</div>
);

/** The waiting state of a card's body, at the size the body will have. */
export const CardSkeleton: FC = () => {
  const classes = useStyles();
  return (
    <div className={classes.chart}>
      <div className={classes.chartInner}>
        <Skeleton variant="rect" width="100%" height="100%" />
      </div>
    </div>
  );
};
