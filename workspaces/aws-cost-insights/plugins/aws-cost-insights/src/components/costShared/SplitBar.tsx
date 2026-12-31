import { FC } from 'react';
import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { formatShare, formatUsd } from './format';

export interface SplitPart {
  key: string;
  label: string;
  /** Null is not measured, so it has no segment. */
  value: number | null;
  color: string;
}

export const Swatch: FC<{ color: string }> = ({ color }) => (
  <Box
    component="span"
    display="inline-block"
    flexShrink={0}
    width={10}
    height={10}
    borderRadius={2}
    style={{ background: color }}
    aria-hidden="true"
  />
);

// One bar split in proportion to its parts. A part above zero always keeps a
// visible sliver, and the text beside the bar carries every figure.
export const SplitBar: FC<{
  label: string;
  parts: ReadonlyArray<SplitPart>;
  unit: 'usd' | 'share';
  height?: number;
}> = ({ label, parts, unit, height = 12 }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const locale = t('costShared.locale');
  const format = unit === 'usd' ? formatUsd : formatShare;
  return (
    <Box
      role="img"
      aria-label={label}
      display="flex"
      height={height}
      flexShrink={0}
      bgcolor="action.hover"
      borderRadius={3}
      overflow="hidden"
      style={{ gap: 2 }}
    >
      {parts.map(({ key, label: name, value, color }) =>
        value !== null && value > 0 ? (
          <Box
            key={key}
            title={`${name}: ${format(value, locale)}`}
            minWidth={4}
            style={{ flex: `${value} 0 0`, background: color }}
          />
        ) : null,
      )}
    </Box>
  );
};

/** The names and shares of a split, on one line that wraps. */
export const ShareLegend: FC<{ parts: ReadonlyArray<SplitPart> }> = ({
  parts,
}) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const locale = t('costShared.locale');
  return (
    <Box
      component="ul"
      display="flex"
      flexWrap="wrap"
      m={0}
      mt={1}
      p={0}
      style={{ listStyle: 'none', gap: '2px 16px' }}
    >
      {parts.map(({ key, label, value, color }) => (
        <Box
          component="li"
          key={key}
          display="flex"
          alignItems="center"
          style={{ gap: 6 }}
        >
          <Swatch color={color} />
          <Typography variant="body2" component="span">
            {label} {value === null ? '—' : formatShare(value, locale)}
          </Typography>
        </Box>
      ))}
    </Box>
  );
};
