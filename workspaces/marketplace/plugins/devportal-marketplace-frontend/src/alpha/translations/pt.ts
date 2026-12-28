/*
 * Copyright The Backstage Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { createTranslationMessages } from '@backstage/core-plugin-api/alpha';
import { extensionsTranslationRef } from './ref';

/**
 * pt translation for plugin.extensions. Only the missing-variable warning is
 * translated; every other key falls back to English.
 * @alpha
 */
const extensionsTranslationPt = createTranslationMessages({
  ref: extensionsTranslationRef,
  messages: {
    'install.errors.missingEnvironmentVariables.title':
      'Faltam variáveis de ambiente no pod do portal',
    'install.errors.missingEnvironmentVariables.names':
      'Esta configuração lê variáveis que o portal não tem: {{names}}.',
    'install.errors.missingEnvironmentVariables.restart':
      'Crie-as como variáveis de ambiente do pod do portal. Uma variável acrescentada ao pod só é lida depois que o portal reinicia: instale depois do reinício.',
    'install.errors.missingEnvironmentVariables.secrets':
      'Senhas, tokens e client secrets também vão em variáveis do pod, nunca digitados no editor: o que o editor grava fica no banco de dados em texto aberto.',
    'install.errors.missingEnvironmentVariables.sourceCode':
      'Veja no código-fonte do plugin o que significa cada valor',
  },
});

export default extensionsTranslationPt;
