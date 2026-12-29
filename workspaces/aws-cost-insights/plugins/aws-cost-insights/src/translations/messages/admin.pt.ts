export const adminPtMessages = {
  'globalPage.title': 'AWS Cost Insights',
  'globalPage.subtitle':
    'Visão financeira consolidada de infraestrutura AWS e workloads da plataforma',
  'globalPage.totalCostTab': 'Custo total',
  'globalPage.breakdownTab': 'Divisão por serviço',
  'globalPage.totalPeriodLabel': 'Gasto Total ({{period}})',
  'globalPage.dailyAverageLabel': 'Média Diária',
  'globalPage.dailyAvgFormat': '~${{avg}}/dia méd',
  'globalPage.totalCostLabel': 'Custo Total AWS',
  'globalPage.dateAxisLabel': 'Data',
  'globalPage.dailyCostTooltip': 'Custo Diário',
  'globalPage.noData':
    'Nenhum dado de custo disponível para o período selecionado.',
  'globalPage.noGroups':
    'Você não está associado a nenhum grupo com tags de custos AWS no catálogo.',
  'globalPage.teamGroupLabel': 'Time / Grupo',
  'globalPage.accountLabel': 'Conta AWS',
  'globalPage.allAccounts': 'Visão do grupo (tags)',
  'globalPage.orgAccounts': 'Organização (todas as contas)',
  'globalPage.fetchError': 'Erro ao carregar dados de custo: {{error}}',
  'globalPage.fetchErrorFallback': 'Erro ao carregar dados de custo',
  'globalPage.fetchGroupsFallback': 'Erro ao carregar grupos do usuário',
  'globalPage.diagnostics.title': 'Diagnósticos',
  'globalPage.diagnostics.subtitle':
    'A conta AWS dos últimos 90 dias e o gasto no cluster de ontem. Cada um tem seu próprio período, por isso não somam o mês acima.',
  'adminCost.title': 'Custo por aplicação',
  'adminCost.subtitle':
    'Quanto cada aplicação custou no mês, sua parte na conta AWS e o que nenhuma aplicação reivindica.',
  'adminCost.tiles.bill': 'Conta AWS',
  'adminCost.tiles.assigned': 'Atribuído às aplicações',
  'adminCost.tiles.databaseAndFiles': 'Banco + arquivos, todas as aplicações',
  'adminCost.tiles.cluster': 'Apps no cluster, estimado',
  'adminCost.tiles.ofBill': '{{percent}} da conta',
  'adminCost.incompleteOne': '1 aplicação tem linhas não medidas neste mês.',
  'adminCost.incompleteMany':
    '{{count}} aplicações têm linhas não medidas neste mês.',
  'adminCost.leftOut':
    'Sem medição neste mês: {{lines}}. O total das aplicações não inclui esse custo, que fica em Não atribuído.',
  'adminCost.columns.application': 'Aplicação',
  'adminCost.columns.cluster': 'Cluster',
  'adminCost.columns.databaseAndFiles': 'Banco + arquivos',
  'adminCost.columns.total': 'Total',
  'adminCost.line.clusterDirect': 'Aplicação no cluster',
  'adminCost.line.idle': 'Capacidade ociosa do cluster',
  'adminCost.platform': 'Plataforma',
  'adminCost.platformHelp':
    'Serviços da plataforma e AWS compartilhada, mantidos com a plataforma em vez de divididos entre as apps.',
  'adminCost.expand': 'Mostrar as linhas de custo de {{app}}',
  'adminCost.collapse': 'Ocultar as linhas de custo de {{app}}',
  'adminCost.unassigned': 'Não atribuído',
  'adminCost.unassignedNote':
    '{{amount}} da conta não está ligado a nenhuma aplicação nem à plataforma: custo de máquinas do cluster que a estimativa do cluster não cobre, e serviços AWS que nenhuma linha reivindica.',
  'adminCost.unassignedNoteUnmeasured':
    '{{amount}} da conta não está ligado a nenhuma aplicação nem à plataforma: linhas sem medição neste mês ({{lines}}), custo de máquinas do cluster que a estimativa do cluster não cobre, e serviços AWS que nenhuma linha reivindica.',
  'adminCost.unassignedExceeds':
    'A estimativa do cluster excede a conta em {{amount}}.',
  'adminCost.filterPlaceholder': 'Filtrar aplicação...',
  'adminCost.shown': '{{shown}} de {{total}} aplicações',
  'adminCost.noMatch': 'Nenhuma aplicação corresponde a “{{query}}”',
  'adminCost.clearSearch': 'Limpar busca',
  'adminCost.noRows': 'Nenhuma aplicação teve custo em {{month}}.',
  'adminCost.tableError':
    'Não foi possível carregar o custo por aplicação: {{error}}',
  'adminCost.tableErrorFallback':
    'Não foi possível carregar o custo por aplicação.',
  'globalCluster.title': 'Gasto no cluster ontem',
  'globalCluster.subtitle':
    'O que as aplicações usaram no cluster da plataforma ontem. Um dia, não um mês.',
  'globalCluster.spend': 'Gasto de ontem',
  'globalCluster.efficiency': 'Eficiência de ontem',
  'globalCluster.error': 'Não foi possível ler o gasto no cluster de ontem.',
  'globalCluster.off':
    'O gasto no cluster está desligado neste portal, porque a fonte não está configurada.',
  'globalCluster.needsPermission':
    'Ler o gasto no cluster exige a permissão de leitura de custos.',
};
