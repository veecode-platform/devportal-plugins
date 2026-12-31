import { FC, ReactNode, useState } from 'react';
import Box from '@material-ui/core/Box';
import Button from '@material-ui/core/Button';
import ButtonBase from '@material-ui/core/ButtonBase';
import Table from '@material-ui/core/Table';
import TableBody from '@material-ui/core/TableBody';
import TableCell from '@material-ui/core/TableCell';
import TableFooter from '@material-ui/core/TableFooter';
import TableHead from '@material-ui/core/TableHead';
import TableRow from '@material-ui/core/TableRow';
import TableSortLabel from '@material-ui/core/TableSortLabel';
import TextField from '@material-ui/core/TextField';
import Typography from '@material-ui/core/Typography';
import { useTheme } from '@material-ui/core/styles';
import ExpandLessIcon from '@material-ui/icons/ExpandLess';
import ExpandMoreIcon from '@material-ui/icons/ExpandMore';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import {
  CostPerAppRow,
  CostPerAppTable,
  amountValue,
} from '../../api/CostPerAppClient';
import {
  CostCard,
  CostValue,
  FigureHelp,
  ScrollArea,
  formatUsd,
  monthPhrase,
} from '../costShared';
import {
  APP_COLUMNS,
  AppColumn,
  columnTotal,
  columnValue,
  sortRows,
  topRows,
} from './appCostModel';

export const COLUMN_LABEL_KEYS = {
  cluster: 'adminCost.columns.cluster',
  database: 'costShared.line.database',
  files: 'costShared.line.files',
  total: 'adminCost.columns.total',
} as const;

// The rows under the apps are a table footer, which the theme draws smaller.
const FONT = { fontSize: '0.875rem' } as const;
const NAME_CELL = { ...FONT, paddingLeft: 8, whiteSpace: 'nowrap' } as const;
const AMOUNT_CELL = {
  ...FONT,
  paddingLeft: 8,
  paddingRight: 8,
  whiteSpace: 'nowrap',
} as const;

/** What the bill leaves unassigned, in words. Null when it is unknown. */
function useUnassignedNote(table: CostPerAppTable): string | null {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const locale = t('costShared.locale');
  const { unassigned } = table;
  if (unassigned.total !== null && unassigned.total < 0) {
    return t('adminCost.unassignedExceeds' as any, {
      amount: formatUsd(-unassigned.total, locale),
    });
  }
  // The note is the Unassigned total: the bill less the apps and the platform.
  if (unassigned.total === null) return null;
  const amount = formatUsd(unassigned.total, locale);
  const unmeasured = (['database', 'files'] as const).filter(
    key => amountValue(unassigned.amounts[key]) === null,
  );
  return unmeasured.length > 0
    ? t('adminCost.unassignedNoteUnmeasured' as any, {
        amount,
        lines: unmeasured.map(key => t(COLUMN_LABEL_KEYS[key])).join(', '),
      })
    : t('adminCost.unassignedNote' as any, { amount });
}

const FiguresRow: FC<{
  name: ReactNode;
  values: ReadonlyArray<number | null | undefined>;
  selected?: boolean;
  onClick?: () => void;
}> = ({ name, values, selected = false, onClick }) => {
  const { palette } = useTheme();
  return (
    <TableRow
      hover={Boolean(onClick)}
      selected={selected}
      onClick={onClick}
      style={{
        cursor: onClick ? 'pointer' : undefined,
        // Some themes fill a selected row with the brand color, under dark text.
        background: selected ? palette.action.selected : undefined,
      }}
    >
      <TableCell style={NAME_CELL}>{name}</TableCell>
      {values.map((value, index) => (
        <TableCell key={APP_COLUMNS[index]} align="right" style={AMOUNT_CELL}>
          {/* Undefined is a figure this row does not have, not one unmeasured. */}
          {value !== undefined && (
            <CostValue value={value} bold={APP_COLUMNS[index] === 'total'} />
          )}
        </TableCell>
      ))}
    </TableRow>
  );
};

/** The card of the list. The filter sits in its header. */
export const AppsTable: FC<{
  span: 2 | 3;
  table: CostPerAppTable;
  month: string;
  selected: string | undefined;
  onSelect: (app: string) => void;
}> = ({ span, table, month, selected, onSelect }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const locale = t('costShared.locale');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<AppColumn>('total');
  const [showAll, setShowAll] = useState(false);
  const note = useUnassignedNote(table);
  const { palette } = useTheme();

  const needle = query.trim().toLowerCase();
  const matching = sortRows(table.rows, sort).filter(row =>
    row.app.toLowerCase().includes(needle),
  );
  const { top, rest } = topRows(matching);
  // A search shows every match, and an app opened from a link is never hidden.
  const opened =
    showAll || needle !== '' || rest.some(({ app }) => app === selected);
  const visible = opened ? matching : top;
  const { platform, unassigned } = table;

  const appRow = (row: CostPerAppRow) => (
    <FiguresRow
      key={row.app}
      name={
        <ButtonBase aria-pressed={row.app === selected}>
          <Typography variant="body2" component="span">
            {row.app}
          </Typography>
        </ButtonBase>
      }
      values={APP_COLUMNS.map(column => columnValue(row, column))}
      selected={row.app === selected}
      onClick={() => onSelect(row.app)}
    />
  );

  return (
    <CostCard
      span={span}
      size="tall"
      title={t('adminCost.title')}
      action={
        <Box display="flex" alignItems="center" style={{ gap: 12 }}>
          <Typography variant="body2" color="textSecondary" noWrap>
            {t('adminCost.shown' as any, {
              shown: String(visible.length),
              total: String(table.rows.length),
            })}
          </Typography>
          <TextField
            placeholder={t('adminCost.filterPlaceholder')}
            variant="outlined"
            size="small"
            type="search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            inputProps={{ 'aria-label': t('adminCost.filterPlaceholder') }}
            style={{ width: 220 }}
          />
        </Box>
      }
    >
      <ScrollArea>
        <Table size="small" aria-label={t('adminCost.title')}>
          <TableHead>
            <TableRow>
              <TableCell style={NAME_CELL}>
                {t('adminCost.columns.application')}
              </TableCell>
              {APP_COLUMNS.map(column => (
                <TableCell key={column} align="right" style={AMOUNT_CELL}>
                  <TableSortLabel
                    active={sort === column}
                    direction="desc"
                    hideSortIcon
                    onClick={() => setSort(column)}
                  >
                    {t(COLUMN_LABEL_KEYS[column])}
                  </TableSortLabel>
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {visible.map(appRow)}
            {needle === '' && rest.length > 0 && (
              <FiguresRow
                name={
                  <ButtonBase aria-expanded={opened}>
                    {opened ? (
                      <ExpandLessIcon fontSize="small" color="action" />
                    ) : (
                      <ExpandMoreIcon fontSize="small" color="action" />
                    )}
                    <Typography
                      variant="body2"
                      component="span"
                      color="textSecondary"
                    >
                      {opened
                        ? t('adminCost.showFewer')
                        : t('adminCost.otherApps' as any, {
                            count: String(rest.length),
                          })}
                    </Typography>
                  </ButtonBase>
                }
                values={
                  opened
                    ? APP_COLUMNS.map(() => undefined)
                    : APP_COLUMNS.map(column => columnTotal(rest, column))
                }
                onClick={() => {
                  // Folding the list lets go of an app that it would hide.
                  if (opened && rest.some(({ app }) => app === selected)) {
                    onSelect(top[0].app);
                  }
                  setShowAll(!opened);
                }}
              />
            )}
          </TableBody>
          <TableFooter
            style={{
              background: palette.action.hover,
              borderTop: `2px solid ${palette.text.secondary}`,
            }}
          >
            {platform && (
              <FiguresRow
                name={
                  <Box display="flex" alignItems="center" style={{ gap: 4 }}>
                    <Typography variant="body2" component="span">
                      {t('adminCost.platform')}
                    </Typography>
                    <FigureHelp
                      label={t('adminCost.platform')}
                      help={t('adminCost.platformHelp')}
                    />
                  </Box>
                }
                values={[
                  amountValue(platform.services),
                  undefined,
                  undefined,
                  platform.total,
                ]}
              />
            )}
            <FiguresRow
              name={
                <Typography variant="body2" component="span">
                  {t('adminCost.unassigned')}
                </Typography>
              }
              values={[
                undefined,
                amountValue(unassigned.amounts.database),
                amountValue(unassigned.amounts.files),
                unassigned.total,
              ]}
            />
          </TableFooter>
        </Table>
      </ScrollArea>

      {table.rows.length === 0 && (
        <Box mt={1}>
          <Typography variant="body2" color="textSecondary">
            {t('adminCost.noRows' as any, {
              month: monthPhrase(month, locale),
            })}
          </Typography>
        </Box>
      )}
      {table.rows.length > 0 && matching.length === 0 && (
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
          <Button size="small" onClick={() => setQuery('')}>
            {t('adminCost.clearSearch')}
          </Button>
        </Box>
      )}
      {note !== null && (
        <Box mt="auto" pt={1.5}>
          <Typography variant="body2" color="textSecondary">
            {note}
          </Typography>
        </Box>
      )}
    </CostCard>
  );
};
