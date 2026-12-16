import Tooltip from '@material-ui/core/Tooltip';
import Typography from '@material-ui/core/Typography';
import type {
  Comparison,
  MeasureUnit,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { useValueTranslation } from '../../translations';
import { describeComparison } from './comparison';
import { useValueFormat } from './format';

export const ChangeLine = ({
  comparison,
  unit,
}: {
  comparison: Comparison;
  unit: MeasureUnit;
}) => {
  const t = useValueTranslation();
  const fmt = useValueFormat();
  const { change, details } = describeComparison(comparison, unit, t, fmt);
  return (
    <Tooltip
      title={
        <>
          {details.map(line => (
            <span key={line} style={{ display: 'block' }}>
              {line}
            </span>
          ))}
        </>
      }
    >
      <Typography variant="body2">{change}</Typography>
    </Tooltip>
  );
};
