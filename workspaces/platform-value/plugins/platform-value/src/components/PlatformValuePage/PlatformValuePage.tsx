import { HeaderTabs } from '@backstage/core-components';
import { makeStyles } from '@material-ui/core/styles';
import {
  Route,
  Routes,
  useLocation,
  useNavigate,
  useResolvedPath,
} from 'react-router-dom';
import { AdoptionTab } from '../AdoptionTab';
import { ValueTab } from '../ValueTab';

const VALUE_PATH = 'value';

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    height: '100vh',
  },
  content: {
    flex: 1,
    minHeight: 0,
    // Each tab renders a Backstage Page, which sizes itself to the viewport;
    // inside this layout it must fill the space left under the tab bar.
    '& > *': { height: '100%' },
  },
});

export const PlatformValuePage = () => {
  const classes = useStyles();
  const location = useLocation();
  const navigate = useNavigate();
  const basePath = useResolvedPath('.').pathname.replace(/\/$/, '');
  const valuePath = `${basePath}/${VALUE_PATH}`;
  const selectedIndex = location.pathname.startsWith(valuePath) ? 1 : 0;

  return (
    <div className={classes.root}>
      <HeaderTabs
        selectedIndex={selectedIndex}
        onChange={index => navigate(index === 1 ? valuePath : basePath)}
        tabs={[
          { id: 'adoption', label: 'Adoption' },
          { id: 'value', label: 'Value' },
        ]}
      />
      <div className={classes.content}>
        <Routes>
          <Route path="/" element={<AdoptionTab />} />
          <Route path={`${VALUE_PATH}/*`} element={<ValueTab />} />
        </Routes>
      </div>
    </div>
  );
};
