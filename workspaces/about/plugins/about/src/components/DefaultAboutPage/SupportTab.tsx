import { ReactNode } from 'react';
import { InfoCard } from '@backstage/core-components';
import { configApiRef, useApi, useApp } from '@backstage/core-plugin-api';
import Avatar from '@mui/material/Avatar';
import Grid from '@mui/material/Grid';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemAvatar from '@mui/material/ListItemAvatar';
import ListItemText from '@mui/material/ListItemText';
import MailIcon from '@mui/icons-material/Mail';
import DescriptionIcon from '@mui/icons-material/Description';
import NearMeIcon from '@mui/icons-material/NearMe';
import ForumIcon from '@mui/icons-material/Forum';
import BusinessIcon from '@mui/icons-material/Business';
import HelpIcon from '@mui/icons-material/Help';

// TODO: re-enable license key validation

type SupportItem = {
  title: string;
  description?: ReactNode;
  url: string;
  icon: ReactNode;
};

const defaultItems: SupportItem[] = [
  {
    title: 'Email',
    description: (
      <>
        You can contact our sales team by e-mail{' '}
        <strong>platform-sales@vee.codes</strong>
      </>
    ),
    url: 'mailto:platform-sales@vee.codes',
    icon: <MailIcon />,
  },
  {
    title: 'Discord',
    description: 'Become a member of our free community',
    url: 'https://discord.gg/pREwxeVzAD',
    icon: <ForumIcon />,
  },
  {
    title: 'Documentation',
    description: 'Check our product documentation online.',
    url: 'https://docs.platform.vee.codes/devportal/intro/',
    icon: <DescriptionIcon />,
  },
  {
    title: 'Website',
    description: 'Learn more about our plans and prices.',
    url: 'https://platform.vee.codes/en/',
    icon: <NearMeIcon />,
  },
  {
    title: 'AWS Marketplace',
    description:
      'Check our product and service offerings for VeeCode Platform.',
    url: 'https://aws.amazon.com/marketplace/seller-profile?id=seller-6k2v2qio4njt4&ref=dtl_prodview-aybwnwq4fx2ts',
    icon: <BusinessIcon />,
  },
];

/** Shows an icon that the portal registers, by name. */
const PortalIcon = ({ name }: { name?: string }) => {
  const app = useApp();
  const Icon = (name && app.getSystemIcon(name)) || HelpIcon;
  return <Icon />;
};

export const SupportTab = () => {
  const configuredItems = useApi(configApiRef)
    .getOptionalConfigArray('about.support.items')
    ?.map(
      (item): SupportItem => ({
        title: item.getString('title'),
        description: item.getOptionalString('description'),
        url: item.getString('url'),
        icon: <PortalIcon name={item.getOptionalString('icon')} />,
      }),
    );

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
            {(configuredItems ?? defaultItems).map(item => (
              <a
                key={`${item.title} ${item.url}`}
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ListItem sx={{ padding: '1rem .5rem' }}>
                  <ListItemAvatar>
                    <Avatar>{item.icon}</Avatar>
                  </ListItemAvatar>
                  <ListItemText
                    primary={item.title}
                    secondary={item.description}
                  />
                </ListItem>
              </a>
            ))}
          </List>
        </InfoCard>
      </Grid>
    </Grid>
  );
};
