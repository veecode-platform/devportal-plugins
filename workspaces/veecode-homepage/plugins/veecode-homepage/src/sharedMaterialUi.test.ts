import fs from 'node:fs';
import path from 'node:path';

// The portal shares Material UI v4 under the exact name `@material-ui/core`. A deep import such as
// `@material-ui/core/Button` does not match that name, so the plugin ships and renders its own copy, whose style
// sheet lands after the portal's and repaints the portal's buttons (the "Administration" menu entry turned black).
const sharedNames = ['@material-ui/core', '@material-ui/core/styles'];

const filesOf = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return filesOf(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });

describe('Material UI v4 comes from the portal', () => {
  it.each(['@backstage/plugin-home', '@backstage/plugin-home-react'])(
    '%s imports it only by the names the portal shares',
    name => {
      const dist = path.join(
        path.dirname(require.resolve(`${name}/package.json`)),
        'dist',
      );
      const files = filesOf(dist);
      const own = files.flatMap(file =>
        Array.from(
          fs
            .readFileSync(file, 'utf8')
            .matchAll(/from '(@material-ui\/core[^']*)'/g),
        )
          .map(match => match[1])
          .filter(source => !sharedNames.includes(source))
          .map(source => `${path.relative(dist, file)}: ${source}`),
      );

      expect(files.length).toBeGreaterThan(0);
      expect(own).toEqual([]);
    },
  );
});
