import Box from '@mui/material/Box';
import { HomeGreeting } from '../homeGretting/HomeGretting';
import { HomeContent } from '../homeContent/HomeContent';

/** Homepage no front-end novo: sem o Page do antigo, que o PageLayout do NFS já desenha. */
export const NfsVeeCodeHomePage = () => (
  <Box
    sx={{
      backgroundColor: 'background.default',
      display: 'flex',
      flexDirection: 'column',
      width: '100%',
      minHeight: '100vh',
    }}
  >
    <HomeGreeting />
    <HomeContent />
  </Box>
);
