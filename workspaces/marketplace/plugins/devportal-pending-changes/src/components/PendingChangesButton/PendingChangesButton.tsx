import { useState, useEffect, useCallback, useRef } from 'react';
import type { CSSProperties } from 'react';
import { Link as BackstageLink } from '@backstage/core-components';
import { useApi } from '@backstage/core-plugin-api';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';

import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import Popover from '@mui/material/Popover';
import Typography from '@mui/material/Typography';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import Snackbar from '@mui/material/Snackbar';
import Alert from '@mui/material/Alert';
import SyncProblemIcon from '@mui/icons-material/SyncProblem';
import AddCircleOutlineIcon from '@mui/icons-material/AddCircleOutline';
import RemoveCircleOutlineIcon from '@mui/icons-material/RemoveCircleOutline';

import { pendingChangesApiRef, PendingChangesResponse } from '../../api';
import { pendingChangesTranslationRef } from '../../translations';

export interface PendingChangesButtonProps {
  color?:
    | 'inherit'
    | 'default'
    | 'primary'
    | 'secondary'
    | 'error'
    | 'info'
    | 'success'
    | 'warning';
  size?: 'small' | 'medium' | 'large';
  badgeColor?:
    | 'primary'
    | 'secondary'
    | 'default'
    | 'error'
    | 'info'
    | 'success'
    | 'warning';
  to?: string;
  layout?: CSSProperties;
  pollingIntervalMs?: number;
}

const extractPluginName = (pkg: string): string => {
  let name = pkg;
  // OCI format: oci://registry/repo:tag!package-name
  const ociIdx = name.indexOf('!');
  if (ociIdx !== -1) name = name.substring(ociIdx + 1);
  // Local path: ./dynamic-plugins/dist/package-name
  const lastSlash = name.lastIndexOf('/');
  if (lastSlash !== -1) name = name.substring(lastSlash + 1);
  // Image tag or digest: package-name@sha256:...
  name = name.replace(/[:@].*$/, '');
  // Strip -dynamic suffix
  name = name.replace(/-dynamic$/, '');
  // Strip everything before "-plugin-" (covers all vendor prefixes)
  // e.g. "red-hat-developer-hub-backstage-plugin-dynamic-home-page" → "dynamic-home-page"
  // e.g. "backstage-community-plugin-todo-backend" → "todo-backend"
  const pluginIdx = name.indexOf('-plugin-');
  if (pluginIdx !== -1) {
    name = name.substring(pluginIdx + '-plugin-'.length);
  } else {
    // Fallback: take last 2 segments for readability
    // e.g. "some-long-unknown-package-name" → "package-name"
    const parts = name.split('-');
    if (parts.length > 3) {
      name = parts.slice(-2).join('-');
    }
  }
  return name;
};

export const PendingChangesButton = ({
  color = 'inherit',
  size = 'small',
  badgeColor = 'warning',
  to = '/marketplace',
  layout,
  pollingIntervalMs = 30000,
}: PendingChangesButtonProps) => {
  const api = useApi(pendingChangesApiRef);
  const { t } = useTranslationRef(pendingChangesTranslationRef);
  const [data, setData] = useState<PendingChangesResponse | null>(null);
  const [snackbarOpen, setSnackbarOpen] = useState(false);
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const initialFetchDone = useRef(false);

  const fetchData = useCallback(async () => {
    try {
      const result = await api.getPendingChanges();
      setData(prev => {
        if (initialFetchDone.current) {
          const prevCount = prev?.count ?? 0;
          if (result.count > prevCount) {
            setSnackbarOpen(true);
          }
        }
        initialFetchDone.current = true;
        return result;
      });
      return !result.denied;
    } catch {
      // silently ignore fetch errors
      return true;
    }
  }, [api]);

  useEffect(() => {
    let id: ReturnType<typeof setInterval> | undefined;
    const poll = async () => {
      if (!(await fetchData())) clearInterval(id);
    };
    if (pollingIntervalMs > 0) id = setInterval(poll, pollingIntervalMs);
    poll();
    return () => clearInterval(id);
  }, [fetchData, pollingIntervalMs]);

  const count = data?.count ?? 0;
  const tooltipText = t('summary', { count });
  const popoverOpen = Boolean(anchorEl);

  return (
    <>
      {count > 0 && (
        <Box sx={layout}>
          <Tooltip title={popoverOpen ? '' : tooltipText}>
            <div>
              <IconButton
                color={color}
                size={size}
                aria-label={tooltipText}
                onClick={e => setAnchorEl(popoverOpen ? null : e.currentTarget)}
              >
                <Badge badgeContent={count} color={badgeColor} max={99}>
                  <SyncProblemIcon fontSize={size} />
                </Badge>
              </IconButton>
            </div>
          </Tooltip>
          <Popover
            open={popoverOpen}
            anchorEl={anchorEl}
            onClose={() => setAnchorEl(null)}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            transformOrigin={{ vertical: 'top', horizontal: 'right' }}
            slotProps={{ paper: { sx: { width: 360, maxHeight: 400 } } }}
          >
            <Box sx={{ p: 2, pb: 1 }}>
              <Typography variant="subtitle2" color="warning.main">
                {tooltipText}
              </Typography>
            </Box>
            <Divider />
            <List dense disablePadding sx={{ py: 0.5 }}>
              {(data?.pendingInstalls ?? []).map(pkg => (
                <ListItem key={pkg}>
                  <ListItemIcon sx={{ minWidth: 32 }}>
                    <AddCircleOutlineIcon fontSize="small" color="success" />
                  </ListItemIcon>
                  <ListItemText
                    primary={extractPluginName(pkg)}
                    primaryTypographyProps={{
                      variant: 'body2',
                      noWrap: true,
                    }}
                    secondary={t('pendingInstall')}
                    secondaryTypographyProps={{ variant: 'caption' }}
                  />
                </ListItem>
              ))}
              {(data?.pendingRemovals ?? []).map(pkg => (
                <ListItem key={pkg}>
                  <ListItemIcon sx={{ minWidth: 32 }}>
                    <RemoveCircleOutlineIcon fontSize="small" color="error" />
                  </ListItemIcon>
                  <ListItemText
                    primary={extractPluginName(pkg)}
                    primaryTypographyProps={{
                      variant: 'body2',
                      noWrap: true,
                    }}
                    secondary={t('pendingRemoval')}
                    secondaryTypographyProps={{ variant: 'caption' }}
                  />
                </ListItem>
              ))}
            </List>
            <Divider />
            <Box sx={{ p: 1, display: 'flex', justifyContent: 'flex-end' }}>
              <Button
                size="small"
                component={BackstageLink}
                to={to}
                onClick={() => setAnchorEl(null)}
              >
                {t('goToMarketplace')}
              </Button>
            </Box>
          </Popover>
        </Box>
      )}
      <Snackbar
        open={snackbarOpen}
        autoHideDuration={8000}
        onClose={() => setSnackbarOpen(false)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          onClose={() => setSnackbarOpen(false)}
          severity="warning"
          variant="filled"
          sx={{ width: '100%' }}
        >
          {tooltipText}
        </Alert>
      </Snackbar>
    </>
  );
};
