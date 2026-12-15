import type {
  MeasureCategory,
  MeasureKind,
  RunCounting,
  SourceId,
} from '@veecode-platform/backstage-plugin-platform-value-common';

export const CATEGORY_LABELS: Record<MeasureCategory, string> = {
  'time-saved': 'Time saved',
  'queue-avoided': 'Queue avoided',
  'loss-avoided': 'Loss avoided',
  adoption: 'Adoption',
};

export const SOURCE_LABELS: Record<SourceId, string> = {
  scaffolder: 'Template runs',
  prometheus: 'Prometheus',
  loki: 'Loki',
};

export const KIND_CHIPS: Record<
  MeasureKind,
  {
    label: string;
    color: 'primary' | 'default';
    variant: 'default' | 'outlined';
  }
> = {
  measured: { label: 'Measured', color: 'primary', variant: 'default' },
  estimated: { label: 'Estimated', color: 'default', variant: 'outlined' },
};

export const NOT_COUNTED_LABELS: Record<
  Extract<RunCounting, { counted: false }>['reason'],
  string
> = {
  'not-completed': 'Not completed',
  'excluded-user': 'Excluded user or group',
  'no-estimate': 'No estimate on the template',
};
