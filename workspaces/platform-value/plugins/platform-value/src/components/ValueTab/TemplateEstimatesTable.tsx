import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
} from '@material-ui/core';
import type { TemplateEstimate } from '@veecode-platform/backstage-plugin-platform-value-common';
import { formatValue } from './format';

export const TemplateEstimatesTable = ({
  templates,
}: {
  templates: TemplateEstimate[];
}) => (
  <Table size="small" aria-label="Templates">
    <TableHead>
      <TableRow>
        <TableCell>Template</TableCell>
        <TableCell>Estimate</TableCell>
        <TableCell>Where the estimate comes from</TableCell>
        <TableCell>Runs</TableCell>
        <TableCell>Counted</TableCell>
        <TableCell>Hours</TableCell>
      </TableRow>
    </TableHead>
    <TableBody>
      {templates.map(template => (
        <TableRow key={template.templateRef}>
          <TableCell>{template.title ?? template.templateRef}</TableCell>
          <TableCell>
            {template.estimateHours === undefined
              ? 'No estimate'
              : formatValue(template.estimateHours, 'hours')}
          </TableCell>
          <TableCell>{template.estimateSource ?? 'Not recorded'}</TableCell>
          <TableCell>{template.runs}</TableCell>
          <TableCell>{template.countedRuns}</TableCell>
          <TableCell>
            {template.estimateHours === undefined && template.countedRuns === 0
              ? 'No estimate'
              : formatValue(template.hours, 'hours')}
          </TableCell>
        </TableRow>
      ))}
    </TableBody>
  </Table>
);
