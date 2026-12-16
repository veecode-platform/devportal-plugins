import { ToggleThemeControl } from './ToggleThemeControl';
import { useTranslation } from '../../hooks/useTranslation';

import type { CSSProperties } from 'react';

export interface ToggleThemeProps {
  title?: string;
  tooltipLight?: string;
  tooltipDark?: string;
  layout?: CSSProperties;
}

export const ToggleThemeButton = ({ title, tooltipLight, tooltipDark, layout }: ToggleThemeProps)  => {
  const { t } = useTranslation();

  return (
    <ToggleThemeControl
      title={title || t('toggleTheme.title')}
      tooltipLight={tooltipLight || t('toggleTheme.tooltipLight')}
      tooltipDark={tooltipDark || t('toggleTheme.tooltipDark')}
      layout={layout}
    />
  );
};
