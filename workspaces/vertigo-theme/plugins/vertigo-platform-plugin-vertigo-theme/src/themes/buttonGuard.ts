/*
 * Button guard. On some 4.x pages (APIs, "Register Existing API") a second copy
 * of the MUI v4 styles injects its `.MuiButtonBase-root` reset (padding 0,
 * radius 0, transparent background, color inherit) after the `.MuiButton-*`
 * rules, and with the same specificity it wins: the button loses its look.
 * These rules repeat the button look with one more class, so they hold
 * whatever the injection order. Hover and disabled are repeated for the same
 * reason. Colors come from the theme palette, passed in.
 */
const guard = '&.MuiButtonBase-root';

export type ButtonGuardColors = {
  primary: string;
  primaryHover: string;
  onPrimary: string;
  radius: number;
  dark: boolean;
};

export const buttonGuard = (c: ButtonGuardColors) => {
  const neutralBg = c.dark ? 'rgba(255, 255, 255, 0.12)' : '#e0e0e0';
  const neutralText = c.dark ? '#ffffff' : 'rgba(0, 0, 0, 0.87)';
  const disabled = {
    color: c.dark ? 'rgba(255, 255, 255, 0.3)' : 'rgba(0, 0, 0, 0.26)',
    backgroundColor: 'transparent',
  };
  return {
    root: { [guard]: { padding: '6px 16px', borderRadius: c.radius } },
    text: { [guard]: { padding: '6px 8px' } },
    textPrimary: { [guard]: { color: c.primary } },
    outlined: {
      [guard]: {
        padding: '5px 15px',
        border: `1px solid ${c.dark ? 'rgba(255, 255, 255, 0.23)' : 'rgba(0, 0, 0, 0.23)'}`,
      },
    },
    outlinedPrimary: { [guard]: { color: c.primary, border: `1px solid ${c.primary}` } },
    contained: {
      [guard]: { color: neutralText, backgroundColor: neutralBg },
      [`${guard}.Mui-disabled`]: { ...disabled, backgroundColor: c.dark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.12)' },
    },
    containedPrimary: {
      [guard]: { color: c.onPrimary, backgroundColor: c.primary },
      [`${guard}:hover`]: { backgroundColor: c.primaryHover },
      [`${guard}.Mui-disabled`]: { ...disabled, backgroundColor: c.dark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.12)' },
    },
  };
};

/**
 * Table cells: Backstage sets `word-break: break-word` on every cell, and in the
 * narrower 4.x content area the catalog and API tables broke names in the
 * middle of a word ("petstor/e"). Words now break only at spaces and hyphens;
 * a single word longer than the whole column still wraps instead of overflowing.
 */
export const tableCellWrap = {
  wordBreak: 'normal',
  overflowWrap: 'break-word',
} as const;

/**
 * Dense tables (catalog, APIs) at 1440 px: with whole words the nine catalog
 * columns need more room than the page has, and the last one, with the favorite
 * star, ended up behind a horizontal scroll. These rules give that room back:
 * narrower side padding (the first column keeps the 20 px of the table title),
 * no reserved space for the hidden sort arrow, and a long link in a description
 * breaks instead of widening its column. `!important` because the tags column
 * sets its padding inline.
 */
const denseCell = '&.MuiTableCell-sizeSmall.MuiTableCell-alignLeft';

export const denseTableCell = {
  [denseCell]: {
    paddingLeft: '8px !important',
    paddingRight: '8px !important',
  },
  [`${denseCell}:first-child`]: { paddingLeft: '20px !important' },
  [`${denseCell} .MuiTableSortLabel-icon`]: { marginLeft: 0, marginRight: -18 },
  [`${denseCell} > span.MuiTypography-root`]: { overflowWrap: 'anywhere' },
} as const;
