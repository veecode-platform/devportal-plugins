import { useTheme } from '@material-ui/core/styles';
import { CostPerAppLineKey } from '../../api/CostPerAppClient';
import { CostLineGroupKey } from './lines';

export interface CostColors {
  line: Record<CostPerAppLineKey, string>;
  group: Record<CostLineGroupKey, string>;
  platform: string;
  unassigned: string;
  /** Capacity that was paid for and not used. */
  idle: string;
}

// Colors come from the theme so the charts follow the light and dark modes.
// Each group keeps one hue, and every bar also carries a text label.
export function useCostColors(): CostColors {
  const { palette } = useTheme();
  return {
    line: {
      clusterDirect: palette.primary.main,
      idle: palette.primary.light,
      database: palette.success.dark,
      files: palette.success.main,
    },
    group: {
      running: palette.primary.main,
      data: palette.success.dark,
    },
    platform: palette.warning.dark,
    unassigned: palette.grey[500],
    idle: palette.type === 'dark' ? palette.grey[700] : palette.grey[400],
  };
}
