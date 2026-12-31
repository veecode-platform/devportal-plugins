import { FC, ReactNode } from 'react';
import Box from '@material-ui/core/Box';
import ButtonBase from '@material-ui/core/ButtonBase';
import Table from '@material-ui/core/Table';
import TableBody from '@material-ui/core/TableBody';
import TableCell from '@material-ui/core/TableCell';
import TableHead from '@material-ui/core/TableHead';
import TableRow from '@material-ui/core/TableRow';
import Typography from '@material-ui/core/Typography';

export interface BarListItem {
  key: string;
  name: string;
  /** The full name, when `name` is a short form of it. */
  title?: string;
  value: number | null;
  /** A row that stands for others has a figure and no bar. */
  bar?: boolean;
  onClick?: () => void;
}

const NAME_CELL = { width: '42%', paddingLeft: 0, paddingRight: 8 } as const;
const VALUE_CELL = {
  width: 96,
  paddingLeft: 8,
  paddingRight: 0,
  whiteSpace: 'nowrap',
} as const;

// Names, bars on one scale from zero, and figures. The bar repeats the figure
// beside it, so only the figure is read out.
export const BarList: FC<{
  label: string;
  items: ReadonlyArray<BarListItem>;
  color: string;
  headers?: { name: string; value: string };
  renderValue: (value: number | null) => ReactNode;
}> = ({ label, items, color, headers, renderValue }) => {
  const longest = Math.max(
    0,
    ...items.map(item => (item.bar === false ? 0 : item.value ?? 0)),
  );
  return (
    <Table size="small" aria-label={label} style={{ tableLayout: 'fixed' }}>
      {headers && (
        <TableHead>
          <TableRow>
            <TableCell style={{ ...NAME_CELL, whiteSpace: 'nowrap' }}>
              {headers.name}
            </TableCell>
            <TableCell />
            <TableCell align="right" style={VALUE_CELL}>
              {headers.value}
            </TableCell>
          </TableRow>
        </TableHead>
      )}
      <TableBody>
        {items.map(({ key, name, title, value, bar = true, onClick }) => {
          const text = (
            <Typography
              variant="body2"
              component="span"
              noWrap
              color={bar ? 'textPrimary' : 'textSecondary'}
              title={title ?? name}
              style={{ display: 'block' }}
            >
              {name}
            </Typography>
          );
          return (
            <TableRow
              key={key}
              hover={Boolean(onClick)}
              onClick={onClick}
              style={{ cursor: onClick ? 'pointer' : undefined }}
            >
              <TableCell style={NAME_CELL}>
                {onClick ? (
                  // The row handles the click that the button raises.
                  <ButtonBase style={{ maxWidth: '100%', textAlign: 'left' }}>
                    {text}
                  </ButtonBase>
                ) : (
                  text
                )}
              </TableCell>
              <TableCell style={{ padding: 0 }}>
                {bar && value !== null && value > 0 && (
                  <Box
                    height={8}
                    minWidth={2}
                    aria-hidden="true"
                    style={{
                      width: `${(value / longest) * 100}%`,
                      background: color,
                      borderRadius: '0 3px 3px 0',
                    }}
                  />
                )}
              </TableCell>
              <TableCell align="right" style={VALUE_CELL}>
                {renderValue(value)}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
};
