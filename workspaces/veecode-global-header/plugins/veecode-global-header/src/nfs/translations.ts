import {
  createTranslationRef,
  createTranslationResource,
} from '@backstage/core-plugin-api/alpha';

/**
 * Textos do botão de tema. O id é próprio porque `plugin.global-header` é também o id das traduções do cabeçalho da
 * Red Hat, que não têm estes textos.
 */
export const toggleThemeTranslationRef = createTranslationRef({
  id: 'plugin.veecode-global-header',
  messages: {
    title: 'Theme',
    tooltipLight: 'Switch to light theme',
    tooltipDark: 'Switch to dark theme',
  },
});

const mensagens = (
  title: string,
  tooltipLight: string,
  tooltipDark: string,
) => ({ title, tooltipLight, tooltipDark });

export const toggleThemeTranslations = createTranslationResource({
  ref: toggleThemeTranslationRef,
  translations: {
    de: async () => ({
      default: mensagens(
        'Design',
        'Zum hellen Design wechseln',
        'Zum dunklen Design wechseln',
      ),
    }),
    es: async () => ({
      default: mensagens(
        'Tema',
        'Cambiar al tema claro',
        'Cambiar al tema oscuro',
      ),
    }),
    fr: async () => ({
      default: mensagens(
        'Thème',
        'Passer au thème clair',
        'Passer au thème sombre',
      ),
    }),
    it: async () => ({
      default: mensagens(
        'Tema',
        'Passa al tema chiaro',
        'Passa al tema scuro',
      ),
    }),
    pt: async () => ({
      default: mensagens(
        'Tema',
        'Alterar o tema para Light',
        'Alterar o tema para Dark',
      ),
    }),
  },
});
