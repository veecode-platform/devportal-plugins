// eslint-disable-next-line no-restricted-syntax
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Box from '@mui/material/Box';
import CardHeader from '@mui/material/CardHeader';
import Divider from '@mui/material/Divider';
import { useTheme } from '@mui/material/styles';
import StatCard from './StatCards';
import HighlightedCard from './HighLightedCard';
import { useCatalog } from '../../hooks/useCatalog';
import AutoAwesomeMotionIcon from '@mui/icons-material/AutoAwesomeMotion';
import FolderCopyIcon from '@mui/icons-material/FolderCopy';
import ExtensionIcon from '@mui/icons-material/Extension';
import { configApiRef, useApi } from '@backstage/core-plugin-api';
import { generateColorVariants } from '../../utils/generateColor';
import { useTranslation } from '../../hooks/useTranslation';

export default function Summary() {
  const { resources, apis, components, loading, error } = useCatalog();
  const { t } = useTranslation();
  const theme = useTheme();
  const isDarkMode = theme.palette.mode === 'dark';
  const configApi = useApi(configApiRef);

  // Zero is a real count, so a catalog that has not answered shows a dash.
  const count = (entities: unknown[]) =>
    loading || error ? '-' : entities.length.toString();

  const data = [
    {
      icon: AutoAwesomeMotionIcon,
      title: t('summary.resources'),
      value: count(resources),
    },
    {
      icon: FolderCopyIcon,
      title: t('summary.components'),
      value: count(components),
    },
    {
      icon: ExtensionIcon,
      title: t('summary.apis'),
      value: count(apis),
    },
  ];

  const color =
    (isDarkMode
      ? configApi.getOptionalString('app.branding.theme.dark.headerColor1')
      : configApi.getOptionalString('app.branding.theme.light.headerColor1')) ??
    '#45556D';
  const colors = generateColorVariants(color, data.length);

  return (
    <Card
      variant="outlined"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        flexGrow: 1,
        overfloyY: 'auto',
      }}
    >
      <CardHeader title={t('summary.title')} />
      <Divider />
      <CardContent>
        <Box
          sx={{
            display: 'grid',
            alignItems: 'center',
            gap: '1rem',
            gridTemplateColumns: 'repeat(4,1fr)',
            [theme.breakpoints.down('lg')]: {
              gridTemplateColumns: '1fr',
            },
          }}
        >
          {data.map((card, index) => (
            <StatCard key={index} {...card} color={colors[index]} />
          ))}
          <HighlightedCard />
        </Box>
      </CardContent>
    </Card>
  );
}
