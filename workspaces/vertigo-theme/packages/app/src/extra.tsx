import { Content, Header, Page } from '@backstage/core-components';
import { Button as BuiButton } from '@backstage/ui';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';

export const ThemeDemoPage = () => (
  <Page themeId="home">
    <Header title="Vertigo theme harness" />
    <Content>
      <Typography component="p">Texto no tema ativo.</Typography>
      <Button variant="contained" color="primary">
        Botão MUI
      </Button>
      <BuiButton variant="primary">Botão BUI</BuiButton>
    </Content>
  </Page>
);
