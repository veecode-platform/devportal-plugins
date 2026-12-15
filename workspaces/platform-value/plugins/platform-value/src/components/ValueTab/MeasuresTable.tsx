import {
  Link,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@material-ui/core';
import type { MeasureSummary } from '@veecode-platform/backstage-plugin-platform-value-common';
import { readingValueText } from './format';
import { CATEGORY_LABELS, SOURCE_LABELS } from './labels';
import { KindChip } from './KindChip';

export const MeasuresTable = ({
  measures,
  onOpen,
}: {
  measures: MeasureSummary[];
  onOpen: (measure: MeasureSummary) => void;
}) => (
  <Table size="small" aria-label="All measures">
    <TableHead>
      <TableRow>
        <TableCell>Measure</TableCell>
        <TableCell>Category</TableCell>
        <TableCell>Value</TableCell>
        <TableCell>Type</TableCell>
        <TableCell>Source</TableCell>
        <TableCell>Days with data</TableCell>
      </TableRow>
    </TableHead>
    <TableBody>
      {measures.map(measure => (
        <TableRow key={measure.id}>
          <TableCell>
            <Link
              component="button"
              variant="body1"
              onClick={() => onOpen(measure)}
            >
              {measure.title}
            </Link>
            {measure.description && (
              <Typography variant="body2" color="textSecondary">
                {measure.description}
              </Typography>
            )}
          </TableCell>
          <TableCell>{CATEGORY_LABELS[measure.category]}</TableCell>
          <TableCell>
            {readingValueText(measure.reading, measure.unit)}
          </TableCell>
          <TableCell>
            <KindChip kind={measure.kind} />
          </TableCell>
          <TableCell>{SOURCE_LABELS[measure.source]}</TableCell>
          <TableCell>
            {`${measure.daysWithData} of ${measure.daysInPeriod}`}
          </TableCell>
        </TableRow>
      ))}
    </TableBody>
  </Table>
);
