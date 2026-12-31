export const ownerPtMessages = {
  'entityCard.cloudTitle': 'Recursos da AWS desta entidade',
  'entityCard.noAnnotationInfo':
    'Rastreamento de custos não configurado para esta entidade. O custo da AWS precisa da annotation aws.amazon.com/cost-insights-tags ou aws.amazon.com/cost-insights-cost-categories, e o custo de uma app precisa da backstage.io/kubernetes-label-selector.',
  'entityCard.cloudSubtitle': 'Filtrados por {{tags}}',
  'entityCard.totalInPeriod': 'Total, {{period}}',
  'entityCard.noData':
    'Nenhum dado de custo encontrado para esta entidade no período selecionado.',
  'entityCard.fetchError':
    'Erro ao carregar dados de custo da entidade: {{error}}',
  'entityCard.fetchErrorFallback':
    'Erro ao carregar dados de custo da entidade',
  'appCost.title': 'Custo de {{app}}',
  'appCost.heroClosed': 'em {{month}}',
  'appCost.heroOpen': 'até agora em {{month}}',
  'appCost.platformNote':
    'Os custos da plataforma (serviços da plataforma e AWS compartilhada) ficam numa linha própria na visão do admin, fora do custo da sua app.',
  'appCost.columns.share': 'Parte',
  'appCost.columns.amount': 'Valor',
  'appCost.noCost': 'Nenhum custo registrado para {{app}} em {{month}}.',
  'appCost.monthNotOffered':
    'O link pede "{{requested}}", que esta página não oferece. Mostrando {{shown}}.',
  'appCost.historyNoCost': 'Sem custo',
  'appCost.historyError': 'Não foi possível carregar',
  'appCost.historyIncomplete': 'Incompleto',
  'appCost.historyIncompleteNote':
    '* O total não inclui uma linha que o mês não mediu.',
  'appCost.barLabel': 'Como o custo da app se divide',
  'appCost.nothingHere':
    'Não há custo para mostrar nesta entidade. O custo dela exige a permissão cost-insights-aws.cost.read.',
  'clusterCard.title': 'Gasto no cluster · últimos 7 dias',
  'clusterCard.subtitle':
    'Custo do cluster que o OpenCost atribui a esta app, pelos preços do OpenCost',
  'clusterCard.workloadHeader': 'Workload / Namespace',
  'clusterCard.efficiencyHeader': 'Eficiência',
  'clusterCard.efficiencyUnmeasured':
    'O cluster não informou a eficiência desta app nos últimos 7 dias.',
  'clusterCard.errorFetching':
    'Não foi possível carregar o gasto no cluster: {{error}}',
  'clusterCard.fetchErrorFallback':
    'Não foi possível carregar o gasto no cluster',
  'clusterCard.off':
    'O gasto no cluster está desligado neste portal, porque a configuração aws.costInsights.opencost.baseUrl do backend está sem valor.',
  'clusterCard.needsPermission':
    'Ler o gasto no cluster desta entidade exige a permissão cost-insights-aws.cost.read.',
  'entityClusterCard.cpuCostHeader': 'Custo CPU (7 dias)',
  'entityClusterCard.ramCostHeader': 'Custo RAM (7 dias)',
  'entityClusterCard.totalHeader': 'Total (7 dias)',
  'entityClusterCard.noWorkload':
    'Nenhum workload encontrado no cluster para este identificador nos últimos 7 dias.',
};
