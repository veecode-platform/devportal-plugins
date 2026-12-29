import { InfoCard, Progress } from '@backstage/core-components';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Grid from '@mui/material/Grid';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemAvatar from '@mui/material/ListItemAvatar';
import ListItemText from '@mui/material/ListItemText';
import Alert from '@mui/material/Alert';
import { VeecodeLogoIcon } from './DevportalIcon';
import { BackstageLogoIcon } from './BackstageLogoIcon';
import { useInfo, useSpec } from '../../hooks';
import {
  devportalVersionText,
  hasUpdate,
  versionOrNotReported,
} from './versionText';
import DescriptionIcon from '@mui/icons-material/Description';
import MemoryIcon from '@mui/icons-material/Memory';
import DeveloperBoardIcon from '@mui/icons-material/DeveloperBoard';

export const AboutTab = () => {
  const { about, loading, error } = useInfo();
  const { lastVersion, notice } = useSpec();

  if (loading) {
    return <Progress />;
  } else if (error) {
    return <Alert severity="error">{error.message}</Alert>;
  }

  return (
    <Grid container direction="row" spacing={3}>
      <Grid item xs={12} md={12}>
        <InfoCard title="Details">
          <List
            sx={{
              display: 'flex',
              flexDirection: 'column',
              padding: 0,
              '& > :nth-of-type(odd)': {
                backgroundColor: 'background.default',
                borderRadius: '4px',
              },
            }}
          >
            {/** Devportal Version */}
            <ListItem sx={{ padding: '1rem .5rem' }}>
              <ListItemAvatar>
                <Avatar>
                  <VeecodeLogoIcon />
                </Avatar>
              </ListItemAvatar>
              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                <ListItemText
                  primary="Devportal Version"
                  secondary={
                    <>
                      {devportalVersionText(
                        about?.devportalVersion,
                        lastVersion,
                      )}
                      {notice && (
                        <Box component="span" sx={{ display: 'block' }}>
                          {notice}
                        </Box>
                      )}
                    </>
                  }
                />
                {hasUpdate(about?.devportalVersion, lastVersion) && (
                  <Chip
                    label="New"
                    sx={{
                      height: '24px',
                      minWidth: '24px',
                      fontSize: '0.75rem',
                      backgroundColor: '#B8B344',
                      ml: 1,
                      alignSelf: 'flex-end',
                      transform: 'translateY(3px)',
                    }}
                  />
                )}
              </Box>
            </ListItem>

            {/** Operating Sistem */}
            <ListItem>
              <ListItemAvatar>
                <Avatar>
                  <DeveloperBoardIcon />
                </Avatar>
              </ListItemAvatar>
              <ListItemText
                primary="Operating System"
                secondary={about?.operatingSystem}
              />
            </ListItem>

            {/** Resource Utilization */}
            <ListItem>
              <ListItemAvatar>
                <Avatar>
                  <MemoryIcon />
                </Avatar>
              </ListItemAvatar>
              <ListItemText
                primary="Resource utilization"
                secondary={about?.resourceUtilization}
              />
            </ListItem>

            {/** Node Version */}
            <ListItem>
              <ListItemAvatar>
                <Avatar>
                  <DescriptionIcon />
                </Avatar>
              </ListItemAvatar>
              <ListItemText
                primary="NodeJS Version"
                secondary={about?.nodeJsVersion}
              />
            </ListItem>

            {/** Backstage Version */}
            <ListItem>
              <ListItemAvatar>
                <Avatar>
                  <BackstageLogoIcon />
                </Avatar>
              </ListItemAvatar>
              <ListItemText
                primary="Backstage Version"
                secondary={versionOrNotReported(about?.backstageVersion)}
              />
            </ListItem>
          </List>
        </InfoCard>
      </Grid>
    </Grid>
  );
};
