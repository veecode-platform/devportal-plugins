export const ownerPtMessages = {
  'entityCard.cloudTitle': 'Recursos da AWS com suas tags',
  'entityCard.cloudTitleWithPeriod':
    'Recursos da AWS com suas tags · {{period}}',
  'entityCard.noAnnotationInfo':
    'Rastreamento de custos não configurado para esta entidade. Adicione a annotation aws.amazon.com/cost-insights-tags no catalog-info para habilitar a visão de custos AWS.',
  'entityCard.cloudSubtitleSingle': 'Recursos dedicados faturados: {{service}}',
  'entityCard.cloudSubtitleMultiple':
    'Recursos de nuvem filtrados por tags AWS ({{tags}})',
  'entityCard.defaultTagFallback': 'padrão',
  'entityCard.totalInPeriod': 'Total, {{period}}',
  'entityCard.totalSeries': 'Total',
  'entityCard.dailyAvgFormat': '~${{avg}}/dia méd',
  'entityCard.totalCostTab': 'Custo total',
  'entityCard.breakdownTab': 'Divisão por serviço',
  'entityCard.noData':
    'Nenhum dado de custo encontrado para esta entidade no período selecionado.',
  'entityCard.fetchError':
    'Erro ao carregar dados de custo da entidade: {{error}}',
  'entityCard.fetchErrorFallback':
    'Erro ao carregar dados de custo da entidade',
  'appCost.title': 'Custo de {{app}}',
  'appCost.heroClosed': 'em {{month}}',
  'appCost.heroOpen': 'até agora em {{month}}',
  'appCost.databaseAndFilesLabel': 'Banco de dados + arquivos',
  'appCost.databaseAndFilesHint':
    'Use este valor para comparar o armazenamento de banco de dados e de arquivos com um serviço gerenciado.',
  'appCost.percentOfTotal': '{{percent}} do total',
  'appCost.platformNote':
    'Os custos da plataforma (serviços da plataforma e AWS compartilhada) ficam numa linha própria na visão do admin, fora do custo da sua app.',
  'appCost.columns.share': 'Parte',
  'appCost.columns.amount': 'Valor',
  'appCost.viewLabel': 'Visualização',
  'appCost.viewMonth': 'Este mês',
  'appCost.viewHistory': 'Últimos 6 meses',
  'appCost.noCost': 'Nenhum custo registrado para {{app}} em {{month}}.',
  'appCost.monthNotOffered':
    'O link pede "{{requested}}", que esta página não oferece. Mostrando {{shown}}.',
  'appCost.technicalTitle': 'Detalhes técnicos',
  'appCost.technicalHint':
    'Valores brutos da AWS e do cluster, cada um com o seu período. Eles não somam o valor do mês acima.',
  'appCost.historyChartLabel': 'Custo mensal de {{app}} por grupo',
  'appCost.historyNoCost': 'Sem custo',
  'appCost.historyError': 'Não foi possível carregar',
  'appCost.historyIncomplete': 'Incompleto',
  'clusterCard.title': 'Gasto no cluster · últimos 7 dias',
  'clusterCard.subtitle':
    'CPU e memória alocadas a esta app no cluster da plataforma',
  'clusterCard.workloadHeader': 'Workload / Namespace',
  'clusterCard.efficiencyHeader': 'Eficiência',
  'clusterCard.efficiencyUnmeasured':
    'O cluster não informou a eficiência desta app nos últimos 7 dias.',
  'clusterCard.errorFetching':
    'Não foi possível carregar o gasto no cluster: {{error}}',
  'clusterCard.fetchErrorFallback':
    'Não foi possível carregar o gasto no cluster',
  'clusterCard.off':
    'O gasto no cluster está desligado neste portal, porque a fonte não está configurada.',
  'clusterCard.needsPermission':
    'Ler o gasto no cluster desta entidade exige a permissão de leitura de custos, porque as anotações de custo dela podem apontar para outra app.',
  'entityClusterCard.cpuCostHeader': 'Custo CPU (7 dias)',
  'entityClusterCard.ramCostHeader': 'Custo RAM (7 dias)',
  'entityClusterCard.totalHeader': 'Total (7 dias)',
  'entityClusterCard.noWorkload':
    'Nenhum workload encontrado no cluster para este identificador nos últimos 7 dias.',
};
