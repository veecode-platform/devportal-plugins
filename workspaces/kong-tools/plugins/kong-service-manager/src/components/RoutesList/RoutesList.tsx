import { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import CardHeader from '@mui/material/CardHeader';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Skeleton from '@mui/material/Skeleton';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogActions from '@mui/material/DialogActions';
import Button from '@mui/material/Button';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import ExtensionIcon from '@mui/icons-material/Extension';
import { useKongServiceManager } from '../../context/KongServiceManagerContext';
import { useTranslation } from '../../hooks/useTranslation';
import type { RouteResponse } from '@veecode-platform/backstage-plugin-kong-service-manager-common';

type RoutesListProps = {
  onEditRoute?: (route: RouteResponse) => void;
  onManagePlugins?: (route: RouteResponse) => void;
  onRouteDeleted?: () => void;
  canEdit?: boolean;
  canDelete?: boolean;
};

export function RoutesList({ onEditRoute, onManagePlugins, onRouteDeleted, canEdit = true, canDelete = true }: RoutesListProps) {
  const { t } = useTranslation();
  const { state, fetchRoutes, removeRoute } = useKongServiceManager();
  const { routes, loading, instance, serviceName } = state;
  const [deleteTarget, setDeleteTarget] = useState<RouteResponse | null>(null);

  useEffect(() => {
    if (instance && serviceName) {
      fetchRoutes();
    }
  }, [instance, serviceName, fetchRoutes]);

  const handleDelete = async () => {
    if (deleteTarget) {
      try {
        await removeRoute(deleteTarget.id);
        setDeleteTarget(null);
        onRouteDeleted?.();
      } catch {
        setDeleteTarget(null);
      }
    }
  };

  if (loading && !routes) {
    return (
      <Card variant="outlined">
        <CardHeader title={t('routesList.title')} />
        <CardContent>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>{t('routesList.columns.name')}</TableCell>
                <TableCell>{t('routesList.columns.protocols')}</TableCell>
                <TableCell>{t('routesList.columns.methods')}</TableCell>
                <TableCell>{t('routesList.columns.paths')}</TableCell>
                <TableCell>{t('routesList.columns.hosts')}</TableCell>
                <TableCell align="right">{t('routesList.columns.actions')}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {Array.from({ length: 3 }).map((_, i) => (
                <TableRow key={i}>
                  {Array.from({ length: 6 }).map((__, j) => (
                    <TableCell key={j}>
                      <Skeleton variant="text" />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    );
  }

  const routeData = routes?.data ?? [];

  return (
    <>
      <Card variant="outlined">
        <CardHeader
          title={t('routesList.title')}
          subheader={t('routesList.routeCount', { total: String(routeData.length) })}
        />
        <CardContent>
          {routeData.length === 0 ? (
            <Typography color="text.secondary">
              {t('routesList.noRoutes')}
            </Typography>
          ) : (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>{t('routesList.columns.name')}</TableCell>
                    <TableCell>{t('routesList.columns.protocols')}</TableCell>
                    <TableCell>{t('routesList.columns.methods')}</TableCell>
                    <TableCell>{t('routesList.columns.paths')}</TableCell>
                    <TableCell>{t('routesList.columns.hosts')}</TableCell>
                    <TableCell align="right">{t('routesList.columns.actions')}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {routeData.map(route => (
                    <TableRow key={route.id}>
                      <TableCell>
                        <Typography variant="body2">
                          {route.name ?? route.id.slice(0, 8)}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Box display="flex" gap={0.5} flexWrap="wrap">
                          {route.protocols.map(p => (
                            <Chip key={p} label={p} size="small" />
                          ))}
                        </Box>
                      </TableCell>
                      <TableCell>
                        <Box display="flex" gap={0.5} flexWrap="wrap">
                          {route.methods?.map(m => (
                            <Chip key={m} label={m} size="small" variant="outlined" />
                          )) ?? '-'}
                        </Box>
                      </TableCell>
                      <TableCell>
                        {route.paths?.join(', ') ?? '-'}
                      </TableCell>
                      <TableCell>
                        {route.hosts?.join(', ') ?? '-'}
                      </TableCell>
                      <TableCell align="right">
                        <Box display="flex" justifyContent="flex-end" gap={0.5}>
                          {onManagePlugins && (
                            <Tooltip title={t('routesList.managePlugins')}>
                              <IconButton
                                size="small"
                                onClick={() => onManagePlugins(route)}
                              >
                                <ExtensionIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          )}
                          {onEditRoute && canEdit && (
                            <Tooltip title={t('routesList.editRoute')}>
                              <IconButton
                                size="small"
                                onClick={() => onEditRoute(route)}
                              >
                                <EditIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          )}
                          {canDelete && (
                            <Tooltip title={t('routesList.deleteRoute')}>
                              <IconButton
                                size="small"
                                color="error"
                                onClick={() => setDeleteTarget(route)}
                              >
                                <DeleteIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          )}
                        </Box>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!deleteTarget} onClose={() => setDeleteTarget(null)}>
        <DialogTitle>{t('routesList.deleteDialog.title')}</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {t('routesList.deleteDialog.confirmBefore')}{' '}
            <strong>{deleteTarget?.name ?? deleteTarget?.id}</strong>
            {t('routesList.deleteDialog.confirmAfter')}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteTarget(null)}>{t('routesList.deleteDialog.cancel')}</Button>
          <Button onClick={handleDelete} color="error" variant="contained">
            {t('routesList.deleteDialog.confirm')}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
