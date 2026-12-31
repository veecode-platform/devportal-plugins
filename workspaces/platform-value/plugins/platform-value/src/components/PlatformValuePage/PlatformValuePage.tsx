import type { ReactNode } from 'react';
import { HeaderTabs } from '@backstage/core-components';
import { makeStyles } from '@material-ui/core/styles';
import {
  Route,
  Routes,
  useLocation,
  useNavigate,
  useResolvedPath,
} from 'react-router-dom';
import { useValueTranslation } from '../../translations';
import { AdoptionTab } from '../AdoptionTab';
import { ValueTab } from '../ValueTab';

const VALUE_PATH = 'value';

const useStyles = makeStyles({
  // The root is a <main> because the theme frames only a <main> that is a
  // direct child of the page layout (margin and rounded corners, which differ
  // between themes); each tab's Page sits one level down and would run edge to
  // edge. The host lays pages out in a flex column and gives every <main> a
  // fixed viewport-based height. Flex sizing with a zero basis ignores that
  // height, so the page and each tab's Page fit under the global header and
  // the tabs.
  root: {
    display: 'flex',
    flexDirection: 'column',
    flex: '1 1 0',
    minHeight: 0,
    height: '100vh',
  },
  content: {
    display: 'flex',
    flexDirection: 'column',
    flex: '1 1 0',
    minHeight: 0,
    '& > *': { flex: '1 1 0', minHeight: 0 },
  },
});

export interface PlatformValuePageProps {
  /** Content of the Adoption tab. By default, Red Hat's page loaded through Scalprum (old frontend system). */
  adoption?: ReactNode;
}

export const PlatformValuePage = ({
  adoption = <AdoptionTab />,
}: PlatformValuePageProps) => {
  const classes = useStyles();
  const location = useLocation();
  const navigate = useNavigate();
  const basePath = useResolvedPath('.').pathname.replace(/\/$/, '');
  const valuePath = `${basePath}/${VALUE_PATH}`;
  const selectedIndex = location.pathname.startsWith(valuePath) ? 1 : 0;
  const t = useValueTranslation();

  return (
    <main className={classes.root}>
      <HeaderTabs
        selectedIndex={selectedIndex}
        onChange={index => navigate(index === 1 ? valuePath : basePath)}
        tabs={[
          { id: 'adoption', label: t('tabs.adoption') },
          { id: 'value', label: t('tabs.value') },
        ]}
      />
      <div className={classes.content}>
        <Routes>
          <Route path="/" element={adoption} />
          <Route path={`${VALUE_PATH}/*`} element={<ValueTab />} />
        </Routes>
      </div>
    </main>
  );
};
