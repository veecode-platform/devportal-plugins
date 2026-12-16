import { CostPerAppLineKey } from '../../api/CostPerAppClient';

export type CostLineGroupKey = 'running' | 'data';

export const COST_LINE_GROUPS: ReadonlyArray<{
  key: CostLineGroupKey;
  lines: ReadonlyArray<CostPerAppLineKey>;
}> = [
  { key: 'running', lines: ['clusterDirect', 'idle'] },
  { key: 'data', lines: ['database', 'files'] },
];

export const LINE_LABEL_KEYS = {
  clusterDirect: 'costShared.line.clusterDirect',
  idle: 'costShared.line.idle',
  database: 'costShared.line.database',
  files: 'costShared.line.files',
} as const;

export const LINE_HELP_KEYS = {
  clusterDirect: 'costShared.lineHelp.clusterDirect',
  idle: 'costShared.lineHelp.idle',
  database: 'costShared.lineHelp.database',
  files: 'costShared.lineHelp.files',
} as const;

export const GROUP_LABEL_KEYS = {
  running: 'costShared.group.running',
  data: 'costShared.group.data',
} as const;

export const SOURCE_LABEL_KEYS = {
  opencost: 'costShared.source.opencost',
  'aws-bill': 'costShared.source.awsBill',
  thanos: 'costShared.source.thanos',
} as const;

export function sourceLabelKey(
  source: string | undefined,
): (typeof SOURCE_LABEL_KEYS)[keyof typeof SOURCE_LABEL_KEYS] | undefined {
  return source && source in SOURCE_LABEL_KEYS
    ? SOURCE_LABEL_KEYS[source as keyof typeof SOURCE_LABEL_KEYS]
    : undefined;
}
