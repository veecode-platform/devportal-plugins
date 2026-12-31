import Box from '@mui/material/Box';
import { HomeGreeting } from '../homeGretting/HomeGretting';
import { HomeContent } from '../homeContent/HomeContent';

/** Home page on the new frontend system: without the Page of the old one, because PageLayout already draws it. */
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
