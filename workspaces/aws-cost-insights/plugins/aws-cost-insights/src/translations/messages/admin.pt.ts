export const adminPtMessages = {
  'globalPage.title': 'Custos AWS',
  'globalPage.tabs.overview': 'Visão geral',
  'globalPage.tabs.apps': 'Aplicações',
  'globalPage.tabs.infrastructure': 'Cluster e banco',
  'globalPage.tabs.bill': 'Fatura AWS',
  'adminCost.title': 'Custo por aplicação',
  'adminCost.details': 'Detalhes',
  'adminCost.seeAll': 'Ver as {{count}}',
  'adminCost.topApps': 'Aplicações que mais custam',
  'adminCost.otherApps': 'Outras {{count}}',
  'adminCost.showFewer': 'Mostrar menos',
  'adminCost.openApp': 'Abrir a aba de custos da app',
  'adminCost.ofBill': '{{percent}} da fatura',
  'adminCost.split.title': 'Fatura AWS de {{month}}',
  'adminCost.split.barLabel': 'Como a fatura se divide',
  'adminCost.split.apps': 'Aplicações',
  'adminCost.split.appsOne': '1 app',
  'adminCost.split.appsMany': '{{count}} apps',
  'adminCost.split.platformHint': 'Serviços comuns',
  'adminCost.split.idleDatabase': 'Banco ocioso',
  'adminCost.split.other': 'Outros custos',
  'adminCost.split.otherHelp':
    'O resto da fatura: o que não está ligado a uma app, à plataforma nem ao banco ocioso.',
  'adminCost.daily.title': 'Gasto por dia',
  'adminCost.daily.byService': 'Por serviço',
  'adminCost.daily.average': 'Média de {{amount}} por dia.',
  'adminCost.daily.today':
    'O dia de hoje, em cinza, ainda está em andamento e fica fora da média.',
  'adminCost.daily.taxes': 'Os impostos, {{amount}}, ficam fora do gráfico.',
  'adminCost.history.title': 'Últimos 6 meses',
  'adminCost.history.openMonth': 'Em cinza, o mês em andamento.',
  'adminCost.cluster.title': 'Cluster',
  'adminCost.cluster.hint': 'Máquinas e controle',
  'adminCost.cluster.machines': 'Máquinas (EC2)',
  'adminCost.cluster.machinesHelp':
    'Todas as instâncias EC2 da fatura. Uma instância que não faz parte do cluster também entra na conta.',
  'adminCost.cluster.controlPlane': 'Controle (EKS)',
  'adminCost.cluster.barLabel': 'Como a capacidade do cluster foi usada',
  'adminCost.cluster.otherUse': 'Outros',
  'adminCost.cluster.idle': 'Ocioso',
  'adminCost.cluster.idleHelp':
    'Capacidade da fatura que o OpenCost não atribuiu a nenhum workload. O custo de cada app inclui uma parte dela.',
  'adminCost.cluster.estimate':
    'As partes são uma estimativa pelo que o OpenCost mediu no cluster.',
  'adminCost.cluster.platformServices': 'Serviço da plataforma',
  'adminCost.cluster.ofCluster': 'Do cluster',
  'adminCost.cluster.notMeasured': 'O uso do cluster não foi medido neste mês.',
  'adminCost.bill.account': 'Conta',
  'adminCost.bill.currentAccount': 'Conta configurada',
  'adminCost.bill.organization': 'Organização (todas as contas)',
  'adminCost.bill.group': 'Grupo {{group}} (tags)',
  'adminCost.bill.total': 'Total',
  'adminCost.bill.services': 'Por serviço',
  'adminCost.bill.taxes': 'Impostos',
  'adminCost.bill.otherServices': 'Outros {{count}} serviços',
  'adminCost.bill.noData': 'Nenhum custo neste período.',
  'adminCost.bill.groupsFailed':
    'Não foi possível carregar seus grupos, então eles não aparecem na lista de contas.',
  'adminCost.bill.error': 'Não foi possível carregar a fatura: {{error}}',
  'adminCost.incompleteOne': '1 aplicação tem linhas não medidas neste mês.',
  'adminCost.incompleteMany':
    '{{count}} aplicações têm linhas não medidas neste mês.',
  'adminCost.leftOut':
    'Sem medição neste mês: {{lines}}. O total das aplicações não inclui esse custo, que fica em Não atribuído.',
  'adminCost.missingSetting':
    'A configuração {{setting}} está sem valor. Linhas que dependem dela: {{lines}}.',
  'adminCost.columns.application': 'Aplicação',
  'adminCost.columns.cluster': 'Cluster',
  'adminCost.columns.total': 'Total',
  'adminCost.line.clusterDirect': 'Uso da app',
  'adminCost.line.idle': 'Capacidade ociosa',
  'adminCost.platform': 'Plataforma',
  'adminCost.platformHelp':
    'Serviços da plataforma e serviços AWS compartilhados. Não são divididos entre as apps. Os serviços da plataforma são o custo do cluster nos namespaces da plataforma, com o mesmo preço usado no custo das apps no cluster.',
  'adminCost.unassigned': 'Não atribuído',
  'adminCost.unassignedNote':
    '{{amount}} da fatura não está ligado a nenhuma aplicação nem à plataforma.',
  'adminCost.unassignedNoteUnmeasured':
    '{{amount}} da fatura não está ligado a nenhuma aplicação nem à plataforma. Isso inclui as linhas sem medição neste mês: {{lines}}.',
  'adminCost.unassignedExceeds':
    'O custo das apps e da plataforma excede a fatura em {{amount}}.',
  'adminCost.filterPlaceholder': 'Filtrar aplicação...',
  'adminCost.shown': '{{shown}} de {{total}} aplicações',
  'adminCost.noMatch': 'Nenhuma aplicação corresponde a “{{query}}”',
  'adminCost.clearSearch': 'Limpar busca',
  'adminCost.noRows': 'Nenhum custo de aplicação registrado em {{month}}.',
  'adminCost.tableError':
    'Não foi possível carregar o custo por aplicação: {{error}}',
  'adminCost.tableErrorFallback':
    'Não foi possível carregar o custo por aplicação.',
  'globalCluster.title': 'Gasto no cluster ontem',
  'globalCluster.subtitle':
    'O que o OpenCost alocou aos namespaces do cluster ontem, incluindo os da plataforma, pelos preços do OpenCost.',
  'globalCluster.spend': 'Gasto de ontem',
  'globalCluster.efficiency': 'Eficiência de ontem',
  'globalCluster.error': 'Não foi possível ler o gasto no cluster de ontem.',
  'globalCluster.off':
    'O gasto no cluster está desligado neste portal, porque a configuração aws.costInsights.opencost.baseUrl do backend está sem valor.',
  'globalCluster.needsPermission':
    'Ler o gasto no cluster exige a permissão cost-insights-aws.cost.read.',
};
