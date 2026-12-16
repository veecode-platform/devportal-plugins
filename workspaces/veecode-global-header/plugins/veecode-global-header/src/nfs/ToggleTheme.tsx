import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { ToggleThemeControl } from '../components/ToggleThemeButton/ToggleThemeControl';
import { toggleThemeTranslationRef } from './translations';

export const ToggleTheme = () => {
  const { t } = useTranslationRef(toggleThemeTranslationRef);
  return (
    <ToggleThemeControl
      title={t('title')}
      tooltipLight={t('tooltipLight')}
      tooltipDark={t('tooltipDark')}
    />
  );
};
