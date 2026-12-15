import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@material-ui/core';
import { Progress, ResponseErrorPanel } from '@backstage/core-components';
import { useApi } from '@backstage/core-plugin-api';
import type { MeasureSeries } from '@veecode-platform/backstage-plugin-platform-value-common';
import useAsync from 'react-use/esm/useAsync';
import { platformValueApiRef } from '../../api';
import { KindChip } from './KindChip';
import { readingDetailText } from './format';
import { SOURCE_LABELS } from './labels';
import type { PeriodDays } from './period';

const Days = ({ series }: { series: MeasureSeries }) => {
  const { measure, points } = series;
  return (
    <>
      <Typography paragraph>
        {measure.description ??
          'No description is configured for this measure.'}
      </Typography>
      <Typography variant="body2">
        {`Source: ${SOURCE_LABELS[measure.source]}`}
      </Typography>
      <div>
        <KindChip kind={measure.kind} />
      </div>
      <Table size="small" aria-label="Values per day">
        <TableHead>
          <TableRow>
            <TableCell>Day</TableCell>
            <TableCell>Value</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {points.map(point => (
            <TableRow key={point.day}>
              <TableCell>{point.day}</TableCell>
              <TableCell>
                {readingDetailText(point.reading, measure.unit)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </>
  );
};

export const MeasureSeriesDetail = ({
  measureId,
  days,
}: {
  measureId: string;
  days: PeriodDays;
}) => {
  const api = useApi(platformValueApiRef);
  const series = useAsync(
    () => api.getSeries(measureId, days),
    [api, measureId, days],
  );

  if (series.error) {
    return <ResponseErrorPanel error={series.error} />;
  }
  if (!series.value) {
    return <Progress />;
  }
  return <Days series={series.value} />;
};
