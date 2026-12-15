import { makeStyles, useTheme } from '@material-ui/core/styles';
import type { Bucket } from '@veecode-platform/backstage-plugin-platform-value-common';
import { sparklineSegments } from './sparklineSegments';

const WIDTH = 240;
const HEIGHT = 36;

const useStyles = makeStyles({
  svg: { display: 'block', width: '100%', height: HEIGHT },
});

export const Sparkline = ({
  buckets,
  label,
}: {
  buckets: readonly Bucket[];
  label: string;
}) => {
  const classes = useStyles();
  const theme = useTheme();
  const segments = sparklineSegments(buckets, WIDTH, HEIGHT);
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="none"
      className={classes.svg}
    >
      {segments.map((segment, index) => (
        <line
          key={index}
          x1={segment.x1}
          y1={segment.y1}
          x2={segment.x2}
          y2={segment.y2}
          stroke={theme.palette.primary.main}
          strokeWidth={2}
          strokeLinecap="round"
          strokeDasharray={segment.dashed ? '4 3' : undefined}
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
};
