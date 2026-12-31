/*
 * Copyright 2024 The Backstage Authors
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
import { homepageTranslationRef } from './ref';

const homepageTranslationPt = createTranslationMessages({
  ref: homepageTranslationRef,
  messages: {
    'greeting.welcome': 'Bem-vindo de volta',
    'greeting.subtitle': 'Vamos começar.',
    'summary.title': 'Resumo',
    'summary.resources': 'Recursos',
    'summary.components': 'Componentes',
    'summary.apis': 'APIs',
    'highlightedCard.title': 'Adicionar novos recursos',
    'highlightedCard.createButton': 'Criar',
    'toolkit.docs': 'Documentação',
    'toolkit.community': 'Comunidade',
    'toolkit.website': 'Site',
    'toolkit.support': 'Suporte',
    'visitedCharts.title': 'Mais Visitados',
    'visitedCharts.total': 'Total',
    'recentlyVisited.title': 'Visitados Recentemente',
    'starredEntities.title': 'Suas Entidades Favoritas',
    'footer.poweredBy': 'Construído com',
    'notifications.title': 'Notificações',
    'notifications.showUnread': 'Mostrar {{total}} notificações não lidas',
  },
});

export default homepageTranslationPt;
