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

import de from './de';
import es from './es';
import fr from './fr';
import italian from './it';
import ja from './ja';
import pt from './pt';
import { extensionsMessages } from './ref';
import { extensionsTranslations } from '.';
import { extensionsTranslationsModule } from '..';

const KEY = 'emptyState.configureBackend';

describe('the text of a Marketplace without its backend', () => {
  it.each([
    ['en', extensionsMessages.emptyState.configureBackend],
    ['de', de.messages[KEY]],
    ['es', es.messages[KEY]],
    ['fr', fr.messages[KEY]],
    ['it', italian.messages[KEY]],
    ['ja', ja.messages[KEY]],
  ])('names the backend package of this plugin in %s', (_language, text) => {
    expect(text).toContain("'devportal-marketplace-backend'");
  });
});

const warningKeys = (messages: object) =>
  Object.keys(messages)
    .filter(key => key.startsWith('install.warnings.'))
    .sort();

describe('marketplace translations', () => {
  it('are a module of the app plugin, the only one the app accepts', () => {
    expect(extensionsTranslationsModule).toMatchObject({
      $$type: '@backstage/FrontendModule',
      pluginId: 'app',
    });
  });

  it('offer Portuguese', () => {
    expect(JSON.stringify(extensionsTranslations)).toContain('"pt"');
  });

  it.each([
    ['de', de],
    ['es', es],
    ['fr', fr],
    ['it', italian],
    ['ja', ja],
    ['pt', pt],
  ])(
    'have every warning of a stored change in %s',
    (_language, { messages }) => {
      expect(warningKeys(messages)).toEqual(
        Object.keys(extensionsMessages.install.warnings)
          .map(key => `install.warnings.${key}`)
          .sort(),
      );
    },
  );
});
