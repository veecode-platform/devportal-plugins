import { FC } from 'react';
import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { ServiceAmount, splitTopServices } from './serviceBreakdown';

// The legend of a stacked breakdown. It is plain text that wraps, not a chart
// legend, so a long list of services cannot push the chart out of its box.
export const ServiceLegend: FC<{
  services: ReadonlyArray<ServiceAmount>;
  colorOf: (name: string) => string;
}> = ({ services, colorOf }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const { shown, rest } = splitTopServices(services);
  const otherName =
    rest.length === 1
      ? t('costShared.breakdown.otherOne')
      : t('costShared.breakdown.otherMany' as any, {
          count: String(rest.length),
        });

  return (
    <Box
      display="flex"
      flexWrap="wrap"
      alignItems="center"
      mt={1.5}
      style={{ gap: '6px 16px' }}
    >
      {shown.map(service => (
        <Box
          key={service.name}
          display="flex"
          alignItems="center"
          style={{ gap: 6, minWidth: 0, maxWidth: 260 }}
        >
          <Box
            flexShrink={0}
            width={10}
            height={10}
            borderRadius={2}
            style={{ background: colorOf(service.name) }}
          />
          <Typography variant="caption" noWrap title={service.name}>
            {service.name}
          </Typography>
        </Box>
      ))}
      {rest.length > 0 && (
        <Typography variant="caption" color="textSecondary">
          {otherName}
        </Typography>
      )}
    </Box>
  );
};
