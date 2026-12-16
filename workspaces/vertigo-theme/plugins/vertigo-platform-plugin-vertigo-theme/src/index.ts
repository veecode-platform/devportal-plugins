export { default } from './nfs';
export { vertigoThemePlugin } from './plugin';
export {
  VertigoLightThemeProvider,
  VertigoDarkThemeProvider,
} from './providers';
export { vertigoLight } from './themes/vertigoLight';
export { vertigoDark } from './themes/vertigoDark';
export { VertigoHeaderBadge } from './components/VertigoHeaderBadge';

// NOTE: custom Lucide system-icons were reverted. Only ~2/10 sidebar icons pass
// through the app icon registry (home, group); the rest are shell-baked, so a
// partial swap left the icon set visually mixed/inconsistent. Documented as a
// partial limitation — the whole set only becomes swappable via image fork.
// See _scratch/VERIFICACAO-RUNTIME.md.
