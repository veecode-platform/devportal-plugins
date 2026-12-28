import { FC, Fragment } from 'react';
import {
  Box,
  Button,
  IconButton,
  Table,
  TableContainer,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableRow,
  TableSortLabel,
  TextField,
  Typography,
} from '@material-ui/core';
import ExpandLessIcon from '@material-ui/icons/ExpandLess';
import ExpandMoreIcon from '@material-ui/icons/ExpandMore';
import SearchIcon from '@material-ui/icons/Search';
import { Link } from '@backstage/core-components';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import {
  COST_PER_APP_LINE_KEYS,
  CostPerAppRow,
  CostPerAppSortKey,
  CostPerAppTable,
  amountValue,
  comparableTotal,
  formatUsd,
  sortRows,
  unmeasuredRowLines,
} from '../../api/CostPerAppClient';
import { DeltaValue, FigureHelp, LineHelp, formatMonth } from '../costShared';
import { AmountText, formatShare, formatSignedUsd } from './AmountText';
import { Load } from './useCostLoad';
import { clusterOf, shareOf, unassignedRemainder } from './appCostModel';

const ADMIN_LINE_LABEL_KEYS = {
  clusterDirect: 'adminCost.line.clusterDirect',
  idle: 'adminCost.line.idle',
  database: 'costShared.line.database',
  files: 'costShared.line.files',
} as const;

// The row sits outside the sorted list, so a rule separates it from the apps.
const SET_APART = { borderTop: '2px solid currentColor' } as const;

// The total and its captions stay on one line; the table scrolls sideways when
// the window is narrower than the columns.
const TOTAL_COLUMN = { whiteSpace: 'nowrap', minWidth: 170 } as const;

// The table's column count: the expand control, the application, then the
// cluster, database, files, database + files and total columns.
const TABLE_COLUMNS = 7;

// The owner tab opens on the month shown here, so the figures match.
export function ownerTabLink(app: string, month: string): string {
  return `/catalog/default/component/${encodeURIComponent(
    app,
  )}/costs?month=${month}`;
}

type Props = {
  month: string;
  previousMonth: string;
  table: CostPerAppTable;
  previous: Load<CostPerAppTable>;
  sort: CostPerAppSortKey;
  onSortChange: (sort: CostPerAppSortKey) => void;
  query: string;
  onQueryChange: (query: string) => void;
  expanded: Record<string, boolean>;
  onToggleExpanded: (app: string) => void;
};

export const AppCostTable: FC<Props> = ({
  month,
  previousMonth,
  table,
  previous,
  sort,
  onSortChange,
  query,
  onQueryChange,
  expanded,
  onToggleExpanded,
}) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const locale = t('costShared.locale');
  const needle = query.trim().toLowerCase();
  const visible = sortRows(table.rows, sort).filter(row =>
    row.app.toLowerCase().includes(needle),
  );

  const previousRows = new Map<string, CostPerAppRow>(
    previous.status === 'ok'
      ? previous.value.rows.map(row => [row.app, row] as const)
      : [],
  );

  const ofBill = (part: number | null) => {
    const share = shareOf(part, table.bill);
    return share === null ? null : (
      <Typography variant="caption" color="textSecondary" component="div">
        {t('adminCost.tiles.ofBill' as any, {
          percent: formatShare(share, locale),
        })}
      </Typography>
    );
  };

  // A delta is drawn only once the previous month has answered. A missing
  // or failed previous month reads as "no data to compare", not as zero.
  const deltaCaption = (row: CostPerAppRow) => {
    if (previous.status === 'idle' || previous.status === 'loading')
      return null;
    const before = previousRows.get(row.app);
    return (
      <DeltaValue
        compact
        current={row.total}
        previous={
          before
            ? comparableTotal(
                before.total,
                unmeasuredRowLines(before),
                unmeasuredRowLines(row),
              )
            : null
        }
        previousMonth={previousMonth}
      />
    );
  };

  const sortHeader = (key: CostPerAppSortKey, label: string) => (
    <TableSortLabel
      active={sort === key}
      direction="desc"
      onClick={() => onSortChange(key)}
    >
      {label}
    </TableSortLabel>
  );

  const { unassigned, platform } = table;
  const remainder = unassignedRemainder(table);
  // The explanation gets a row of its own under the figures, so it wraps across the table.
  let explanation: string | null = null;
  if (unassigned.total !== null && unassigned.total < 0) {
    explanation = t('adminCost.unassignedExceeds' as any, {
      amount: formatUsd(-unassigned.total),
    });
  } else if (unassigned.total !== null && remainder !== null) {
    const amount = formatSignedUsd(remainder);
    const unmeasured = (['database', 'files'] as const).filter(
      key => amountValue(unassigned.amounts[key]) === null,
    );
    explanation =
      unmeasured.length > 0
        ? t('adminCost.unassignedNoteUnmeasured' as any, {
            amount,
            lines: unmeasured
              .map(key => t(ADMIN_LINE_LABEL_KEYS[key]))
              .join(', '),
          })
        : t('adminCost.unassignedNote' as any, { amount });
  }

  return (
    <>
      <Box
        display="flex"
        alignItems="center"
        flexWrap="wrap"
        mb={2}
        style={{ gap: 16 }}
      >
        <TextField
          placeholder={t('adminCost.filterPlaceholder')}
          variant="outlined"
          size="small"
          value={query}
          onChange={event => onQueryChange(event.target.value)}
          inputProps={{ 'aria-label': t('adminCost.filterPlaceholder') }}
          InputProps={{
            startAdornment: (
              <SearchIcon color="action" style={{ marginRight: 8 }} />
            ),
          }}
          style={{ maxWidth: 280 }}
        />
        {needle !== '' && (
          <Typography variant="body2" color="textSecondary">
            {t('adminCost.shown' as any, {
              shown: String(visible.length),
              total: String(table.rows.length),
            })}
          </Typography>
        )}
      </Box>

      <TableContainer>
        <Table size="small" aria-label={t('adminCost.title')}>
          <TableHead>
            <TableRow>
              <TableCell />
              <TableCell>{t('adminCost.columns.application')}</TableCell>
              <TableCell align="right">
                {t('adminCost.columns.cluster')}
              </TableCell>
              <TableCell align="right">
                {t('costShared.line.database')}
              </TableCell>
              <TableCell align="right">{t('costShared.line.files')}</TableCell>
              <TableCell align="right">
                {sortHeader(
                  'databaseAndFiles',
                  t('adminCost.columns.databaseAndFiles'),
                )}
              </TableCell>
              <TableCell align="right" style={TOTAL_COLUMN}>
                {sortHeader('total', t('adminCost.columns.total'))}
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {visible.map(row => {
              const isOpen = Boolean(expanded[row.app]);
              return (
                <Fragment key={row.app}>
                  <TableRow hover>
                    <TableCell padding="checkbox">
                      <IconButton
                        size="small"
                        aria-expanded={isOpen}
                        aria-label={
                          isOpen
                            ? t('adminCost.collapse' as any, { app: row.app })
                            : t('adminCost.expand' as any, { app: row.app })
                        }
                        onClick={() => onToggleExpanded(row.app)}
                      >
                        {isOpen ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                      </IconButton>
                    </TableCell>
                    <TableCell style={{ whiteSpace: 'nowrap' }}>
                      <Link to={ownerTabLink(row.app, month)}>{row.app}</Link>
                    </TableCell>
                    {[
                      clusterOf(row),
                      amountValue(row.amounts.database),
                      amountValue(row.amounts.files),
                      row.databaseAndFiles,
                    ].map((value, index) => (
                      <TableCell key={index} align="right">
                        <AmountText value={value} />
                      </TableCell>
                    ))}
                    <TableCell align="right" style={TOTAL_COLUMN}>
                      <AmountText value={row.total} bold />
                      {ofBill(row.total)}
                      {deltaCaption(row)}
                    </TableCell>
                  </TableRow>
                  {isOpen && (
                    <TableRow>
                      <TableCell />
                      <TableCell colSpan={TABLE_COLUMNS - 1}>
                        <Box display="flex" flexWrap="wrap" style={{ gap: 24 }}>
                          {COST_PER_APP_LINE_KEYS.map(key => (
                            <Box
                              key={key}
                              display="flex"
                              alignItems="center"
                              style={{ gap: 4 }}
                            >
                              <Typography variant="body2">
                                {t(ADMIN_LINE_LABEL_KEYS[key])}
                              </Typography>
                              <LineHelp line={key} />
                              <AmountText
                                value={amountValue(row.amounts[key])}
                              />
                            </Box>
                          ))}
                        </Box>
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              );
            })}
          </TableBody>
          <TableFooter>
            {platform !== undefined && (
              <TableRow>
                <TableCell style={SET_APART} />
                <TableCell style={SET_APART}>
                  <Box display="flex" alignItems="center" style={{ gap: 4 }}>
                    <Typography variant="body2" component="span">
                      {t('adminCost.platform')}
                    </Typography>
                    <FigureHelp
                      label={t('adminCost.platform')}
                      help={t('adminCost.platformHelp')}
                    />
                  </Box>
                </TableCell>
                <TableCell align="right" style={SET_APART}>
                  <AmountText value={amountValue(platform.services)} />
                </TableCell>
                {/* The platform has no database or files figure. */}
                <TableCell align="right" style={SET_APART}>
                  —
                </TableCell>
                <TableCell align="right" style={SET_APART}>
                  —
                </TableCell>
                <TableCell align="right" style={SET_APART}>
                  —
                </TableCell>
                <TableCell
                  align="right"
                  style={{ ...SET_APART, ...TOTAL_COLUMN }}
                >
                  <AmountText value={platform.total} bold />
                  {ofBill(platform.total)}
                </TableCell>
              </TableRow>
            )}
            <TableRow>
              <TableCell style={SET_APART} />
              <TableCell style={SET_APART}>
                <Typography component="span" style={{ fontWeight: 700 }}>
                  {t('adminCost.unassigned')}
                </Typography>
              </TableCell>
              <TableCell style={SET_APART} />
              {[
                amountValue(unassigned.amounts.database),
                amountValue(unassigned.amounts.files),
                unassigned.databaseAndFiles,
              ].map((value, index) => (
                <TableCell key={index} align="right" style={SET_APART}>
                  <AmountText value={value} />
                </TableCell>
              ))}
              <TableCell
                align="right"
                style={{ ...SET_APART, ...TOTAL_COLUMN }}
              >
                <AmountText value={unassigned.total} bold />
                {ofBill(unassigned.total)}
              </TableCell>
            </TableRow>
            {explanation !== null && (
              <TableRow>
                <TableCell colSpan={TABLE_COLUMNS}>
                  <Typography
                    variant="body2"
                    color="textSecondary"
                    component="div"
                  >
                    {explanation}
                  </Typography>
                </TableCell>
              </TableRow>
            )}
          </TableFooter>
        </Table>
      </TableContainer>

      {table.rows.length === 0 && (
        <Typography
          variant="body2"
          color="textSecondary"
          style={{ marginTop: 8 }}
        >
          {t('adminCost.noRows' as any, { month: formatMonth(month, locale) })}
        </Typography>
      )}
      {table.rows.length > 0 && visible.length === 0 && (
        <Box
          display="flex"
          alignItems="center"
          flexWrap="wrap"
          mt={1}
          style={{ gap: 12 }}
        >
          <Typography variant="body2" color="textSecondary">
            {t('adminCost.noMatch' as any, { query: query.trim() })}
          </Typography>
          <Button size="small" onClick={() => onQueryChange('')}>
            {t('adminCost.clearSearch')}
          </Button>
        </Box>
      )}
    </>
  );
};
