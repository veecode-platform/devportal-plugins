import { createTranslationMessages } from '@backstage/core-plugin-api/alpha';
import { platformValueTranslationRef } from './ref';

export const ptMessages = {
  'tabs.adoption': 'Adoção',
  'tabs.value': 'Valor',
  'page.title': 'Adoption Insights',
  'page.subtitle': 'O que a plataforma economiza, lido dos sistemas',
  'page.periodLabel': 'Período',
  'page.periodOption': 'Últimos {{days}} dias',
  'page.periodLine': 'Últimos {{days}} dias: {{from}} a {{to}}',
  'page.refreshFailed': 'Não foi possível atualizar os valores: {{message}}',
  'page.retry': 'Tentar de novo',
  'permission.title': 'Permissão necessária',
  'permission.text':
    'Peça a um administrador a permissão {{permission}} para ver estes valores.',
  'adoptionNotAvailable.title': 'O Adoption Insights não está disponível',
  'adoptionNotAvailable.text':
    'Esta aba mostra a página do Adoption Insights. Instale e habilite os plugins do Adoption Insights, e mantenha a rota deles registrada, para vê-la aqui.',
  'collection.label': 'Estado da coleta',
  'collection.upToDate': 'Coleta em dia',
  'collection.stale': 'Coleta atrasada',
  'collection.failing': 'Coleta com falha',
  'collection.neverCollected': 'Ainda sem coleta',
  'collection.line':
    'Última coleta {{time}}. {{configured}} de {{total}} fontes conectadas.',
  'collection.lineWithoutSuccess':
    'Nenhuma coleta deu certo ainda. {{configured}} de {{total}} fontes conectadas.',
  'collection.collect': 'Coletar agora',
  'collection.collecting': 'Coletando…',
  'collection.startFailed': 'A coleta não começou: {{message}}',
  'collection.stillRunning':
    'A coleta ainda está rodando. A página mostra o resultado na próxima vez que carregar.',
  'collection.sourceError': '{{source}}: {{message}}',
  'pillars.label': 'Pilares',
  'pillars.timeSaved.title': 'Tempo ganho',
  'pillars.timeSaved.definition':
    'Horas de trabalho manual que os templates substituíram, pela estimativa de cada um.',
  'pillars.queueAvoided.title': 'Fila evitada',
  'pillars.queueAvoided.definition':
    'Pedidos que viraram autosserviço: criados no portal, sem chamado ao time de plataforma.',
  'pillars.lossAvoided.title': 'Perda evitada',
  'pillars.lossAvoided.definition':
    'Gasto e risco que a plataforma evitou, como as fontes conectadas medem.',
  'pillars.adoption.title': 'Adoção',
  'pillars.adoption.definition':
    'Times e pessoas que usaram a plataforma no período.',
  'measures.timeSaved.label': 'horas ganhas',
  'measures.timeSaved.title': 'Tempo ganho',
  'measures.timeSaved.description':
    'Execuções concluídas por pessoas fora dos grupos excluídos, vezes a estimativa de cada template.',
  'measures.templateRuns.label': 'execuções sem chamado',
  'measures.templateRuns.title': 'Execuções',
  'measures.templateRuns.description':
    'Execuções concluídas de templates por pessoas fora dos grupos excluídos.',
  'measures.runDuration.label': 'até ficar pronto, na mediana',
  'measures.runDuration.title': 'Mediana até ficar pronto',
  'measures.runDuration.description':
    'Mediana dos minutos entre iniciar e concluir uma execução, nas execuções que contam.',
  'measures.runsWithoutEstimate.label': 'execuções sem estimativa',
  'measures.runsWithoutEstimate.title': 'Execuções sem estimativa',
  'measures.runsWithoutEstimate.description':
    'Execuções que contam cujo template não tinha estimativa, do total de execuções que contam.',
  'measures.templateUsers.label': 'pessoas rodaram um template',
  'measures.templateUsers.title': 'Pessoas',
  'measures.templateUsers.description':
    'Pessoas distintas que concluíram uma execução de template, fora dos grupos excluídos. Uma execução sem pessoa identificada não conta como pessoa.',
  'values.hours': '{{value}} h',
  'values.minutes': '{{value}} min',
  'values.people': '{{value}} pessoas',
  'values.onePerson': '1 pessoa',
  'values.percent': '{{value}}%',
  'values.dollars': 'US$ {{value}}',
  'values.outOf': '{{value}} de {{outOf}}',
  'values.couldNotRead': 'Não foi possível ler',
  'badge.measured': 'Medido',
  'badge.estimated': 'Estimado',
  'noData.notCollected': 'Sem coleta',
  'noData.sourceNotConfigured': 'Fonte não conectada',
  'noData.noRuns': 'Sem execuções',
  'noData.noEstimate': 'Sem estimativa',
  'noData.emptyResult': 'Sem valor retornado',
  'comparison.suffix': 'vs. período anterior',
  'comparison.unavailable': 'Sem comparação',
  'comparison.rising': '↑ {{value}}',
  'comparison.falling': '↓ {{value}}',
  'comparison.level': '{{value}}',
  'comparison.withSuffix': '{{change}} {{suffix}}',
  'comparison.currentIncomplete':
    'Alguns dias deste período não foram coletados.',
  'comparison.previousIncomplete':
    'O período anterior não foi coletado por inteiro.',
  'comparison.noValue': 'Um dos períodos não tem valor.',
  'comparison.windows':
    '{{currentFrom}} a {{currentTo}} contra {{previousFrom}} a {{previousTo}}. Hoje fica de fora porque ainda está em andamento.',
  'notConnected.value': 'Fonte não conectada',
  'notConnected.noMeasureLossAvoided':
    'Nenhuma fonte mede este pilar ainda. Um administrador conecta uma ao adicionar uma medida do Prometheus ou do Loki com categoria loss-avoided em platformValue.measures.',
  'notConnected.noMeasureAdoption':
    'Nenhuma fonte mede este pilar ainda. Um administrador conecta uma ao adicionar uma medida do Prometheus ou do Loki com categoria adoption em platformValue.measures.',
  'notConnected.noMeasureOther':
    'Nenhuma medida está configurada para este pilar.',
  'notConnected.sourceNotConfigured':
    'As medidas deste pilar leem {{sources}}, que não está configurado.',
  'sourceNames.scaffolder': 'Execuções de template',
  'sourceNames.prometheus': 'Prometheus',
  'sourceNames.loki': 'Loki',
  'trend.titlePerWeek': '{{measure}} por semana',
  'trend.titlePerDay': '{{measure}} por dia',
  'trend.showTable': 'Ver como tabela',
  'trend.showChart': 'Ver como gráfico',
  'trend.legendWeek':
    'Semana cortada pelo período, em andamento ou coletada só em parte aparece tracejada. Semana sem coleta fica em branco, nunca em zero.',
  'trend.legendDay':
    'Hoje, ainda em andamento, aparece tracejado. Dia sem coleta fica em branco, nunca em zero.',
  'trend.bucketNotCollected': 'Sem coleta',
  'trend.bucketClipped': 'Semana cortada pelo período',
  'trend.bucketInProgress': 'Em andamento',
  'trend.bucketGaps': '{{collected}} de {{days}} dias coletados',
  'trend.sparkline': 'Tendência de {{measure}}',
  'trend.columns.period': 'Período',
  'trend.columns.value': 'Valor',
  'trend.columns.note': 'Observação',
  'how.title': 'Como é calculado',
  'how.counts': 'O que conta',
  'how.included': 'O que entra',
  'how.leftOut': 'O que fica de fora',
  'how.source': 'De onde vem',
  'how.timeSaved.counts':
    'Para cada execução concluída, as horas que o dono do template estimou para fazer o mesmo trabalho à mão.',
  'how.timeSaved.includes':
    'Execuções de pessoas fora dos grupos excluídos, em dias cobertos pela coleta.',
  'how.timeSaved.excludes':
    'Execuções que falharam ou foram canceladas, e execuções de {{groups}}. Template sem estimativa aparece como Sem estimativa, nunca como zero hora.',
  'how.timeSaved.excludesNoGroups':
    'Execuções que falharam ou foram canceladas. Template sem estimativa aparece como Sem estimativa, nunca como zero hora.',
  'how.timeSaved.source':
    'Scaffolder do portal. A estimativa é a anotação veecode.io/time-saved do template, como estava quando a execução começou.',
  'how.templateRuns.counts':
    'Execuções concluídas de templates. Cada uma é um ambiente ou serviço criado sem chamado.',
  'how.templateRuns.includes':
    'Todos os templates, executados por pessoas fora dos grupos excluídos, em dias cobertos pela coleta.',
  'how.templateRuns.excludes':
    'Execuções que falharam ou foram canceladas, e execuções de {{groups}}.',
  'how.templateRuns.excludesNoGroups':
    'Execuções que falharam ou foram canceladas.',
  'how.templateRuns.source':
    'Scaffolder do portal. Comparar com a espera de um chamado depende do sistema de chamados, que não está conectado.',
  'how.configuredSource':
    '{{source}}, combinado no período por {{aggregation}}.',
  'how.aggregation.sum': 'soma',
  'how.aggregation.avg': 'média',
  'how.aggregation.max': 'máximo',
  'how.aggregation.last': 'último valor',
  'how.aggregation.median': 'mediana',
  'how.aggregation.distinct': 'contagem distinta',
  'detail.title': 'Detalhe por pilar',
  'detail.subtitle':
    'As tabelas de templates somam o número do card. Um pilar sem templates lista as suas medidas.',
  'detail.otherMeasures': 'Outras medidas',
  'detail.otherMeasuresLabel': '{{pillar}}: outras medidas',
  'detail.columns.template': 'Template',
  'detail.columns.estimatePerRun': 'Estimativa por execução',
  'detail.columns.estimateSource': 'De onde vem a estimativa',
  'detail.columns.runs': 'Execuções',
  'detail.columns.runsWithEstimate': 'Execuções com estimativa',
  'detail.columns.hours': 'Horas',
  'detail.columns.medianToReady': 'Mediana até ficar pronto',
  'detail.columns.measure': 'Medida',
  'detail.columns.value': 'Valor',
  'detail.columns.type': 'Tipo',
  'detail.columns.source': 'Fonte',
  'detail.estimateNotRecorded': 'Não registrado',
  'detail.estimateFilledLater':
    '(preenchida depois, pela estimativa atual do template)',
  'detail.total': 'Total',
  'detail.noTemplates': 'Nenhuma execução de template conta neste período.',
  'sources.title': 'Fontes',
  'sources.columns.source': 'Fonte',
  'sources.columns.state': 'Estado',
  'sources.columns.lastSuccess': 'Último sucesso',
  'sources.columns.coveredFrom': 'Coberto desde',
  'sources.columns.measures': 'Medidas',
  'sources.states.upToDate': 'Em dia',
  'sources.states.late': 'Atrasada',
  'sources.states.failing': 'Com falha',
  'sources.states.neverCollected': 'Nunca coletada',
  'sources.states.notConfigured': 'Não configurada',
  'sources.empty': '–',
  'format.numberLocale': 'pt-BR',
  'format.dateLocale': 'pt-BR',
  'format.range': '{{from}} a {{to}}',
};

const platformValuePtMessages = createTranslationMessages({
  ref: platformValueTranslationRef,
  full: true,
  messages: ptMessages,
});

export default platformValuePtMessages;
