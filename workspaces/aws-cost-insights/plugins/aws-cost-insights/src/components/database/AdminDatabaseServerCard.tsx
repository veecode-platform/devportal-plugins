import { FC } from 'react';
import Box from '@material-ui/core/Box';
import Card from '@material-ui/core/Card';
import CardContent from '@material-ui/core/CardContent';
import Table from '@material-ui/core/Table';
import TableBody from '@material-ui/core/TableBody';
import TableCell from '@material-ui/core/TableCell';
import TableHead from '@material-ui/core/TableHead';
import TableRow from '@material-ui/core/TableRow';
import Typography from '@material-ui/core/Typography';
import { useTheme } from '@material-ui/core/styles';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { CostPerAppTable, formatUsd } from '../../api/CostPerAppClient';
import { CostValue, useCostColors } from '../costShared';
import { formatShare } from '../adminCost/AmountText';
import { formatSessions, formatSize } from './format';
import { barWidths, isMissing, isMostlyIdle } from './model';

const LegendItem: FC<{ color: string; label: string; amount: number }> = ({
  color,
  label,
  amount,
}) => (
  <Box role="listitem" display="flex" alignItems="center" style={{ gap: 8 }}>
    <Box
      width={12}
      height={12}
      borderRadius={2}
      style={{ background: color }}
    />
    <Typography variant="body2">{label}</Typography>
    <CostValue value={amount} />
  </Box>
);

// The shared server for the month, split by app, other databases and idle.
export const AdminDatabaseServerCard: FC<{ table: CostPerAppTable }> = ({
  table,
}) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const theme = useTheme();
  const colors = useCostColors();
  const locale = t('costShared.locale');
  const server = table.databaseServer;

  const header = (
    <>
      <Typography variant="h6">{t('databaseCost.admin.title')}</Typography>
      <Typography variant="body2" color="textSecondary">
        {t('databaseCost.admin.subtitle')}
      </Typography>
    </>
  );

  // A month the backend cannot split has no server figures, so there is no bar.
  if (isMissing(server)) {
    return (
      <Card variant="outlined" style={{ marginTop: 24 }}>
        <CardContent>
          {header}
          <Box mt={2}>
            <Typography variant="body2" color="textSecondary">
              {t('databaseCost.admin.notMeasured')}
            </Typography>
          </Box>
        </CardContent>
      </Card>
    );
  }

  const idleColor = theme.palette.action.disabledBackground;
  // The bar and the legend read this one list, so their order always matches.
  const segments = [
    ...table.rows.flatMap(row =>
      isMissing(row.database)
        ? []
        : [
            {
              name: row.app,
              label: t('databaseCost.admin.segmentApp' as any, {
                app: row.app,
                amount: formatUsd(row.database.server),
              }),
              amount: row.database.server,
              color: colors.line.database,
            },
          ],
    ),
    {
      name: t('databaseCost.admin.otherDatabases'),
      label: t('databaseCost.admin.segmentOther' as any, {
        amount: formatUsd(server.usedByOther),
      }),
      amount: server.usedByOther,
      color: colors.unassigned,
    },
    {
      name: t('databaseCost.admin.idle'),
      label: t('databaseCost.admin.segmentIdle' as any, {
        amount: formatUsd(server.unused),
      }),
      amount: server.unused,
      color: idleColor,
    },
  ];
  const widths = barWidths(segments.map(segment => segment.amount));
  // Under the platform rule idle is never charged to an app, so its column is always zero.
  const showIdle = server.idleRule === 'share';

  return (
    <Card variant="outlined" style={{ marginTop: 24 }}>
      <CardContent>
        {header}

        <Box display="flex" flexWrap="wrap" mt={2} mb={2} style={{ gap: 32 }}>
          <Box>
            <Typography variant="body2" color="textSecondary">
              {t('databaseCost.admin.instanceCost')}
            </Typography>
            <Typography variant="h6" component="p">
              <CostValue value={server.instanceCost} />
            </Typography>
          </Box>
          <Box>
            <Typography variant="body2" color="textSecondary">
              {t('databaseCost.admin.dataCost')}
            </Typography>
            <Typography variant="h6" component="p">
              <CostValue value={server.dataCost} />
            </Typography>
          </Box>
          <Box>
            <Typography variant="body2" color="textSecondary">
              {t('databaseCost.admin.idleShare')}
            </Typography>
            <Typography variant="h6" component="p">
              {formatShare(server.unusedShare, locale)}
            </Typography>
          </Box>
        </Box>

        <Box
          role="img"
          aria-label={t('databaseCost.admin.barLabel')}
          display="flex"
          height={16}
          borderRadius={4}
          overflow="hidden"
          bgcolor="action.hover"
        >
          {segments.map((segment, index) => (
            <Box
              key={index}
              title={segment.label}
              height="100%"
              style={{
                width: `${widths[index]}%`,
                background: segment.color,
                borderRight: `2px solid ${theme.palette.background.paper}`,
              }}
            />
          ))}
        </Box>
        <Box
          role="list"
          display="flex"
          flexWrap="wrap"
          mt={1}
          mb={2}
          style={{ gap: 16 }}
        >
          {segments.map((segment, index) => (
            <LegendItem
              key={index}
              color={segment.color}
              label={segment.name}
              amount={segment.amount}
            />
          ))}
        </Box>
        <Box mb={2}>
          <Typography variant="body2" color="textSecondary">
            {t('databaseCost.admin.barCaption')}
          </Typography>
        </Box>

        {isMostlyIdle(server.unusedShare) && (
          <Typography variant="body2" style={{ marginBottom: 16 }}>
            {t('databaseCost.admin.idleMostly')}
          </Typography>
        )}

        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>{t('databaseCost.admin.columns.app')}</TableCell>
              <TableCell align="right">
                {t('databaseCost.admin.columns.sessions')}
              </TableCell>
              <TableCell align="right">
                {t('databaseCost.admin.columns.share')}
              </TableCell>
              <TableCell align="right">
                {t('databaseCost.admin.columns.size')}
              </TableCell>
              <TableCell align="right">
                {t('databaseCost.admin.columns.server')}
              </TableCell>
              {showIdle && (
                <TableCell align="right">
                  {t('databaseCost.admin.idle')}
                </TableCell>
              )}
              <TableCell align="right">
                {t('databaseCost.admin.columns.data')}
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {table.rows.map(row => {
              const detail = row.database;
              if (isMissing(detail)) {
                return (
                  <TableRow key={row.app}>
                    <TableCell>{row.app}</TableCell>
                    {Array.from({ length: showIdle ? 6 : 5 }, (_, index) => (
                      <TableCell key={index} align="right">
                        <CostValue value={null} />
                      </TableCell>
                    ))}
                  </TableRow>
                );
              }
              return (
                <TableRow key={row.app}>
                  <TableCell>{row.app}</TableCell>
                  <TableCell align="right">
                    {formatSessions(detail.avgActiveSessions, locale)}
                  </TableCell>
                  <TableCell align="right">
                    {formatShare(detail.capacityShare, locale)}
                  </TableCell>
                  <TableCell align="right">
                    {formatSize(detail.sizeBytes, locale)}
                  </TableCell>
                  <TableCell align="right">
                    <CostValue value={detail.server} />
                  </TableCell>
                  {showIdle && (
                    <TableCell align="right">
                      <CostValue value={detail.idle} />
                    </TableCell>
                  )}
                  <TableCell align="right">
                    <CostValue value={detail.data} />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>

        <Box mt={1}>
          <Typography variant="body2" color="textSecondary">
            {t(
              server.idleRule === 'share'
                ? 'databaseCost.admin.idleRule.share'
                : 'databaseCost.admin.idleRule.platform',
            )}
          </Typography>
        </Box>
      </CardContent>
    </Card>
  );
};
