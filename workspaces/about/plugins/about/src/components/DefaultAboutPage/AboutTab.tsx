import { InfoCard, Progress } from '@backstage/core-components';
import Avatar from '@mui/material/Avatar';
import Grid from '@mui/material/Grid';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemAvatar from '@mui/material/ListItemAvatar';
import ListItemText from '@mui/material/ListItemText';
import Alert from '@mui/material/Alert';
import { VeecodeLogoIcon } from './DevportalIcon';
import { BackstageLogoIcon } from './BackstageLogoIcon';
import { useInfo } from '../../hooks';
import { versionOrNotReported } from './versionText';
import DescriptionIcon from '@mui/icons-material/Description';
import MemoryIcon from '@mui/icons-material/Memory';
import DeveloperBoardIcon from '@mui/icons-material/DeveloperBoard';

export const AboutTab = () => {
  const { about, loading, error } = useInfo();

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
              <ListItemText
                primary="Devportal Version"
                secondary={versionOrNotReported(about?.devportalVersion)}
              />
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
