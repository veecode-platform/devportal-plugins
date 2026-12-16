import { useTheme } from '@mui/material/styles';
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined';
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined';
import { appThemeApiRef, useApi } from '@backstage/core-plugin-api';
import { IconButtonComponent } from './IconButtonComponent';

import type { CSSProperties } from 'react';

/**
 * @public
 */
export interface ToggleThemeControlProps {
  title: string;
  tooltipLight: string;
  tooltipDark: string;
  layout?: CSSProperties;
}

/** Botão de tema sem tradução própria: quem usa passa os textos. */
export const ToggleThemeControl = ({
  title,
  tooltipLight,
  tooltipDark,
  layout,
}: ToggleThemeControlProps) => {
  const appThemeApi = useApi(appThemeApiRef);
  const theme = useTheme();
  const isDarkMode = theme.palette.mode === 'dark';
  const tooltip = isDarkMode ? tooltipLight : tooltipDark;
  const themeIds = appThemeApi.getInstalledThemes();

  const handleSetTheme = (
    e: React.MouseEvent<HTMLButtonElement, MouseEvent>,
  ) => {
    const newThemeId = isDarkMode ? 'light' : 'dark';
    e.preventDefault();
    e.stopPropagation();
    if (themeIds.some(it => it.id === newThemeId)) {
      appThemeApi.setActiveThemeId(newThemeId);
    } else {
      appThemeApi.setActiveThemeId(undefined);
    }
  };

  return (
    <IconButtonComponent
      title={tooltip}
      handleClick={handleSetTheme}
      color="inherit"
      label={title}
      layout={layout}
    >
      {isDarkMode ? <LightModeOutlinedIcon /> : <DarkModeOutlinedIcon />}
    </IconButtonComponent>
  );
};
