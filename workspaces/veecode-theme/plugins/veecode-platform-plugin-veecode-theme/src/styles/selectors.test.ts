import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// A production build of Material UI v4 renames every class that does not start
// with Mui: BackstageHeader-header-12 becomes jss12. A rule that looks for such
// a name works in development and does nothing in the portal.
it.each(readdirSync(__dirname).filter(file => file.endsWith('.css')))(
  '%s has no selector for a class that a production build renames',
  file => {
    const css = readFileSync(join(__dirname, file), 'utf8').replace(
      /\/\*[^]*?\*\//g,
      '',
    );
    expect(css.match(/\[class[*^]?=["'](Backstage|makeStyles)[^\]]*\]/g)).toBe(
      null,
    );
  },
);
