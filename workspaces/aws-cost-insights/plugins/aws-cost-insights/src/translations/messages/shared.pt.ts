export const sharedPtMessages = {
  'costShared.locale': 'pt-BR',
  'costShared.monthLabel': 'Mês',
  'costShared.monthInProgress': '{{month}} (em andamento)',
  'costShared.openMonth': 'Mês em andamento',
  'costShared.line.clusterDirect': 'Sua app no cluster',
  'costShared.line.idle': 'Sua parte da capacidade ociosa do cluster',
  'costShared.line.database': 'Banco de dados',
  'costShared.line.files': 'Arquivos',
  'costShared.lineHelp.clusterDirect':
    'Custo do cluster que o OpenCost atribui aos workloads da própria app, pelo preço do OpenCost ou, quando o portal lê a fatura amortizada e ele é menor, pelo preço das máquinas EC2 na fatura.',
  'costShared.lineHelp.idle':
    'A parte da capacidade ociosa do cluster que o OpenCost atribui à app, pelo preço do OpenCost ou, quando o portal lê a fatura amortizada e ele é menor, pelo preço das máquinas EC2 na fatura.',
  'costShared.lineHelp.database':
    'A parte da app no servidor de banco, pela carga das consultas dela, mais a parte nas outras cobranças do RDS, pelo tamanho do banco dela.',
  'costShared.lineHelp.files':
    'A parte da app nas cobranças do EFS, pelo espaço que os arquivos dela ocupam.',
  'costShared.group.running': 'Rodando sua app',
  'costShared.group.data': 'Seus dados',
  'costShared.source.opencost': 'o uso do cluster',
  'costShared.source.awsBill': 'a fatura da AWS',
  'costShared.source.thanos': 'as métricas de banco e arquivos',
  'costShared.helpButton': 'Como {{line}} é calculado',
  'costShared.unmeasured': 'Não medido neste mês',
  'costShared.unmeasuredHelp':
    'Esta linha não tem medição no mês. Ela fica de fora, sem contar como zero.',
  'costShared.incomplete': 'Incompleto: {{lines}} sem medição',
  'costShared.coverage':
    'Dias medidos dos {{period}} do período: cluster {{cluster}}, banco {{database}}, arquivos {{files}}.',
  'costShared.databaseHours':
    'O uso do banco foi medido em {{measured}} das {{total}} horas dos dias dele. As outras horas usam a média.',
  'costShared.leftOut':
    'Sem medição neste mês: {{lines}}. O total não inclui esse custo.',
  'costShared.sourceError': 'Não foi possível ler {{source}} neste mês.',
  'costShared.loading': 'Carregando',
  'costShared.loadError': 'Não foi possível carregar esta parte.',
  'costShared.forbidden':
    'Você não tem permissão para ver os custos da AWS. Peça a um administrador a permissão cost-insights-aws.cost.read.',
  'costShared.retry': 'Tentar de novo',
  'costShared.delta.same': 'Praticamente igual a {{month}}',
  'costShared.delta.up': '{{amount}} a mais que {{month}}',
  'costShared.delta.down': '{{amount}} a menos que {{month}}',
  'costShared.delta.none': 'Sem dados comparáveis de {{month}}',
  'costShared.breakdown.dayTotal': 'Total do dia',
  'costShared.breakdown.otherOne': '+1 outro serviço',
  'costShared.breakdown.otherMany': '+{{count}} outros serviços',
};
