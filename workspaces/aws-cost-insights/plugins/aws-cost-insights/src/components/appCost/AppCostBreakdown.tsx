import { FC, Fragment, useState } from 'react';
import Box from '@material-ui/core/Box';
import ButtonBase from '@material-ui/core/ButtonBase';
import Table from '@material-ui/core/Table';
import TableBody from '@material-ui/core/TableBody';
import TableCell from '@material-ui/core/TableCell';
import TableHead from '@material-ui/core/TableHead';
import TableRow from '@material-ui/core/TableRow';
import Typography from '@material-ui/core/Typography';
import ChevronRightIcon from '@material-ui/icons/ChevronRight';
import ExpandMoreIcon from '@material-ui/icons/ExpandMore';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { AppCost, AppDatabaseDetail } from '../../api/CostPerAppClient';
import {
  CostValue,
  GROUP_LABEL_KEYS,
  LINE_LABEL_KEYS,
  LineHelp,
  Swatch,
  TABULAR_NUMS,
  formatShare,
  useCostColors,
} from '../costShared';
import { formatSessions, formatSize } from '../database/format';
import { isMissing } from '../database/model';
import { appCostGroups } from './groups';

const SERVER_ROW_ID = 'app-cost-database-server';
const DATA_ROW_ID = 'app-cost-database-data';
const LINE_INDENT = 40;
const DETAIL_INDENT = 64;

// The owner's part of the database line. Idle capacity charged to the app is
// part of its server cost here, so the rows add up to the line. The sessions and the share
// of the server come only to holders of the cost read permission; without
// them the server row has no note.
const DatabaseDetailRows: FC<{
  detail: AppDatabaseDetail;
  showShares: boolean;
}> = ({ detail, showShares }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const locale = t('costShared.locale');
  const { avgActiveSessions, capacityShare } = detail;
  const serverNote =
    typeof avgActiveSessions === 'number' && typeof capacityShare === 'number'
      ? t('databaseCost.owner.serverDetail' as any, {
          sessions: formatSessions(avgActiveSessions, locale),
          share: formatShare(capacityShare, locale),
        })
      : null;
  const dataNote = t('databaseCost.owner.dataSize' as any, {
    size: formatSize(detail.sizeBytes, locale),
  });

  return (
    <>
      <TableRow id={SERVER_ROW_ID}>
        <TableCell style={{ paddingLeft: DETAIL_INDENT }}>
          <Typography variant="body2">
            {t('databaseCost.owner.server')}
          </Typography>
          {serverNote !== null && (
            <Typography variant="body2" color="textSecondary">
              {serverNote}
            </Typography>
          )}
        </TableCell>
        {showShares && <TableCell />}
        <TableCell align="right">
          <CostValue value={detail.server + detail.idle} />
        </TableCell>
      </TableRow>
      <TableRow id={DATA_ROW_ID}>
        <TableCell style={{ paddingLeft: DETAIL_INDENT }}>
          <Typography variant="body2">
            {t('databaseCost.owner.data')}
          </Typography>
          <Typography variant="body2" color="textSecondary">
            {dataNote}
          </Typography>
        </TableCell>
        {showShares && <TableCell />}
        <TableCell align="right">
          <CostValue value={detail.data} />
        </TableCell>
      </TableRow>
    </>
  );
};

// A receipt: one row per group and line, with the share of the total and the
// amount. Shares appear only when every line is measured.
export const AppCostBreakdown: FC<{ cost: AppCost }> = ({ cost }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const colors = useCostColors();
  const [databaseOpen, setDatabaseOpen] = useState(false);
  const locale = t('costShared.locale');
  const detail = isMissing(cost.database) ? null : cost.database;
  const { groups, lineAmount, shareTotal: total } = appCostGroups(cost);
  const shareText = (amount: number | null): string | null =>
    total !== null && amount !== null
      ? formatShare(amount / total, locale)
      : null;

  return (
    <Table size="small">
      <TableHead>
        <TableRow>
          <TableCell />
          {total !== null && (
            <TableCell align="right">{t('appCost.columns.share')}</TableCell>
          )}
          <TableCell align="right">{t('appCost.columns.amount')}</TableCell>
        </TableRow>
      </TableHead>
      {groups.map(group => (
        <TableBody key={group.key}>
          <TableRow>
            <TableCell>
              <Box display="flex" alignItems="center" style={{ gap: 8 }}>
                <Swatch color={colors.group[group.key]} />
                <Typography variant="subtitle2" component="h3">
                  {t(GROUP_LABEL_KEYS[group.key])}
                </Typography>
              </Box>
            </TableCell>
            {total !== null && (
              <TableCell align="right">
                <span style={TABULAR_NUMS}>{shareText(group.amount)}</span>
              </TableCell>
            )}
            <TableCell align="right">
              <CostValue value={group.amount} bold />
            </TableCell>
          </TableRow>
          {group.lines.map(key => {
            const amount = lineAmount(key);
            const hasDetail = key === 'database' && detail !== null;
            return (
              <Fragment key={key}>
                <TableRow>
                  <TableCell style={{ paddingLeft: LINE_INDENT }}>
                    <Box display="flex" alignItems="center" style={{ gap: 4 }}>
                      {hasDetail ? (
                        <ButtonBase
                          aria-expanded={databaseOpen}
                          aria-controls={
                            databaseOpen
                              ? `${SERVER_ROW_ID} ${DATA_ROW_ID}`
                              : undefined
                          }
                          onClick={() => setDatabaseOpen(!databaseOpen)}
                          style={{ gap: 4 }}
                        >
                          {databaseOpen ? (
                            <ExpandMoreIcon fontSize="small" />
                          ) : (
                            <ChevronRightIcon fontSize="small" />
                          )}
                          <Typography variant="body2" component="span">
                            {t(LINE_LABEL_KEYS[key])}
                          </Typography>
                        </ButtonBase>
                      ) : (
                        <Typography variant="body2">
                          {t(LINE_LABEL_KEYS[key])}
                        </Typography>
                      )}
                      <LineHelp
                        line={key}
                        extra={
                          hasDetail
                            ? t('databaseCost.owner.changes')
                            : undefined
                        }
                      />
                    </Box>
                  </TableCell>
                  {total !== null && (
                    <TableCell align="right">
                      <span style={TABULAR_NUMS}>{shareText(amount)}</span>
                    </TableCell>
                  )}
                  <TableCell align="right">
                    <CostValue value={amount} />
                  </TableCell>
                </TableRow>
                {key === 'database' && detail !== null && databaseOpen && (
                  <DatabaseDetailRows
                    detail={detail}
                    showShares={total !== null}
                  />
                )}
              </Fragment>
            );
          })}
        </TableBody>
      ))}
    </Table>
  );
};
