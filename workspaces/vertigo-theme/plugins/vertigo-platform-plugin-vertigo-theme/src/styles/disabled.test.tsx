import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Button,
  Table,
  TableCell,
  TableHead,
  TableRow,
  TableSortLabel,
} from '@material-ui/core';
import { UnifiedThemeProvider } from '@backstage/theme';
import { vertigoDark } from '../themes/vertigoDark';
import { vertigoLight } from '../themes/vertigoLight';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

// A column that cannot be sorted, such as "Actions", has a disabled sort label.
// Its title is a text to read, and not a control that is turned off.
it.each([
  ['light', vertigoLight],
  ['dark', vertigoDark],
])(
  'fades a disabled button, but not a column title, in the %s theme',
  async (_, theme) => {
    const style = document.createElement('style');
    style.textContent = readFileSync(
      join(__dirname, 'component-fixes.css'),
      'utf8',
    );
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    await act(async () =>
      root.render(
        <UnifiedThemeProvider theme={theme}>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>
                  <TableSortLabel disabled>Actions</TableSortLabel>
                </TableCell>
              </TableRow>
            </TableHead>
          </Table>
          <Button disabled>Import</Button>
        </UnifiedThemeProvider>,
      ),
    );
    // jsdom goes by the order of the rules and ignores specificity
    document.body.append(style);
    const opacity = (selector: string) =>
      getComputedStyle(container.querySelector(selector)!).opacity;
    expect(opacity('button.Mui-disabled')).toBe('0.38');
    expect(opacity('th .Mui-disabled')).toBe('1');
    await act(async () => root.unmount());
    style.remove();
    container.remove();
  },
);
