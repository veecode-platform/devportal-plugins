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
 * pt translation for plugin.extensions. Only the warnings of a stored change are
 * translated; every other key falls back to English.
 * @alpha
 */
const extensionsTranslationPt = createTranslationMessages({
  ref: extensionsTranslationRef,
  messages: {
    'install.warnings.missingEnvironmentVariables':
      '{{name}} lê variáveis de ambiente que o portal não tem: {{names}}.',
    'install.warnings.environmentVariablesAdvice':
      'Crie-as como variáveis de ambiente do pod do portal antes de reiniciar o portal. Senhas, tokens e client secrets também vão em variáveis do pod, nunca digitados no editor: o que o editor grava fica no banco de dados em texto aberto.',
    'install.warnings.missingInstallationFile':
      '{{key}} não está definida. A mudança foi gravada no banco de dados, e nenhum arquivo de instalação é escrito.',
    'install.warnings.missingBackendPackage':
      '{{name}} precisa do pacote de backend dele, que não está instalado: {{backend}}. Instale-o e configure-o antes de reiniciar o portal.',
    'install.warnings.conflictingConfigKeys':
      'A configuração de {{name}} e a de outros pacotes ligados dão valores diferentes às mesmas chaves: {{keys}}. Use o mesmo valor em todos antes de reiniciar o portal, ou ele não sobe.',
    'install.warnings.missingPackages':
      'Estes pacotes de {{name}} ficaram fora da instalação: {{packages}}.',
    'install.warnings.packagesAdded':
      'Estes pacotes do plugin não estavam na configuração gravada e foram acrescentados ao editor: {{packages}}. Eles são instalados quando você salvar.',
  },
});

export default extensionsTranslationPt;
