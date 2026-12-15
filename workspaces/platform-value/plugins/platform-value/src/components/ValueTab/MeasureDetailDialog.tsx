import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
} from '@material-ui/core';
import type { MeasureSummary } from '@veecode-platform/backstage-plugin-platform-value-common';
import { MeasureSeriesDetail } from './MeasureSeriesDetail';
import { TIME_SAVED_MEASURE_ID } from './builtinMeasures';
import { TimeSavedBreakdown } from './TimeSavedBreakdown';
import type { PeriodDays } from './period';

export const MeasureDetailDialog = ({
  measure,
  days,
  onClose,
}: {
  measure: MeasureSummary | null;
  days: PeriodDays;
  onClose: () => void;
}) => (
  <Dialog
    open={measure !== null}
    onClose={onClose}
    fullWidth
    maxWidth="md"
    aria-labelledby="measure-detail-title"
  >
    {measure && (
      <>
        <DialogTitle id="measure-detail-title">{measure.title}</DialogTitle>
        <DialogContent>
          {measure.id === TIME_SAVED_MEASURE_ID ? (
            <TimeSavedBreakdown days={days} />
          ) : (
            <MeasureSeriesDetail measureId={measure.id} days={days} />
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>Close</Button>
        </DialogActions>
      </>
    )}
  </Dialog>
);
