export const sharedPtMessages = {
  'costShared.locale': 'pt-BR',
  'costShared.monthLabel': 'Mês',
  'costShared.monthInProgress': '{{month}} (em andamento)',
  'costShared.openMonth': 'Mês em andamento · atualiza diariamente',
  'costShared.soFar': 'até agora',
  'costShared.line.clusterDirect': 'Sua app no cluster',
  'costShared.line.idle': 'Sua parte da capacidade ociosa do cluster',
  'costShared.line.database': 'Banco de dados',
  'costShared.line.files': 'Arquivos',
  'costShared.lineHelp.clusterDirect':
    'Processador, memória e disco que os contêineres da própria app usaram no cluster, pelo preço das máquinas do cluster.',
  'costShared.lineHelp.idle':
    'Capacidade do cluster que foi paga e não foi usada, dividida entre as apps na proporção do que cada uma usa.',
  'costShared.lineHelp.database':
    'O tempo em que as consultas da sua app ocuparam o servidor de banco compartilhado, pelo custo por hora do servidor, mais disco e backups divididos pelo tamanho do banco de cada app.',
  'costShared.lineHelp.files':
    'O armazenamento de arquivos dividido pelo espaço que os arquivos de cada app ocupam.',
  'costShared.group.running': 'Rodando sua app',
  'costShared.group.data': 'Seus dados',
  'costShared.source.opencost': 'o uso do cluster',
  'costShared.source.awsBill': 'a fatura da AWS',
  'costShared.source.thanos': 'as métricas de banco e arquivos',
  'costShared.helpButton': 'Como {{line}} é calculado',
  'costShared.unmeasured': 'Não medido neste mês',
  'costShared.unmeasuredHelp':
    'Esta linha não teve medição no mês, então fica de fora em vez de contar como zero.',
  'costShared.incomplete': 'Incompleto: {{lines}} sem medição',
  'costShared.coverage':
    'Dias medidos dos {{period}} do período: cluster {{cluster}}, banco {{database}}, arquivos {{files}}.',
  'costShared.databaseHours':
    'O uso do banco foi medido em {{measured}} das {{total}} horas dos dias dele. As outras horas usam a média.',
  'costShared.leftOut':
    'Sem medição neste mês: {{lines}}. O total não inclui esse custo.',
  'costShared.sourceError': 'Não foi possível ler {{source}} neste mês.',
  'costShared.loadError': 'Não foi possível carregar esta parte.',
  'costShared.retry': 'Tentar de novo',
  'costShared.delta.same': 'Praticamente igual a {{month}}',
  'costShared.delta.up': '{{amount}} a mais que {{month}}',
  'costShared.delta.down': '{{amount}} a menos que {{month}}',
  'costShared.delta.none': 'Sem dados de {{month}} para comparar',
  'costShared.delta.sameShort': '≈ igual a {{month}}',
  'costShared.delta.upShort': '+{{amount}} vs {{month}}',
  'costShared.delta.downShort': '−{{amount}} vs {{month}}',
  'costShared.delta.noneShort': 'sem dados de {{month}}',
  'costShared.breakdown.dayTotal': 'Total do dia',
  'costShared.breakdown.otherOne': '+1 outro serviço',
  'costShared.breakdown.otherMany': '+{{count}} outros serviços',
};
