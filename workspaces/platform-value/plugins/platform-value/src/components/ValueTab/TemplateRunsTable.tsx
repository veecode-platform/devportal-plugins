import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
} from '@material-ui/core';
import type {
  RunCounting,
  TemplateRun,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { formatDateTime, formatValue } from './format';
import { NOT_COUNTED_LABELS } from './labels';

function countingText(counting: RunCounting): string {
  return counting.counted
    ? `Yes, ${formatValue(counting.estimateHours, 'hours')}`
    : `No: ${NOT_COUNTED_LABELS[counting.reason]}`;
}

export const TemplateRunsTable = ({ runs }: { runs: TemplateRun[] }) => (
  <Table size="small" aria-label="Runs">
    <TableHead>
      <TableRow>
        <TableCell>Template</TableCell>
        <TableCell>Started by</TableCell>
        <TableCell>Status</TableCell>
        <TableCell>Started</TableCell>
        <TableCell>Duration</TableCell>
        <TableCell>Counts?</TableCell>
      </TableRow>
    </TableHead>
    <TableBody>
      {runs.map(run => (
        <TableRow key={run.taskId}>
          <TableCell>{run.templateTitle ?? run.templateRef}</TableCell>
          <TableCell>{run.createdBy}</TableCell>
          <TableCell>{run.status}</TableCell>
          <TableCell>{formatDateTime(run.createdAt)}</TableCell>
          <TableCell>
            {run.durationMinutes === undefined
              ? 'Not recorded'
              : formatValue(run.durationMinutes, 'minutes')}
          </TableCell>
          <TableCell>{countingText(run.counting)}</TableCell>
        </TableRow>
      ))}
    </TableBody>
  </Table>
);
