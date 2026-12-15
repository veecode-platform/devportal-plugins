import { Typography } from '@material-ui/core';
import { useTheme } from '@material-ui/core/styles';
import useMeasure from 'react-use/esm/useMeasure';
import type {
  DailyPoint,
  MeasureSeries,
} from '@veecode-platform/backstage-plugin-platform-value-common';
import { formatValue, readingDetailText } from './format';

const SLOT_MIN_WIDTH = 24;
const MIN_WIDTH = 480;
const HEIGHT = 200;
const PEAK_TOP = 20;
const BASELINE = 170;
const MARK_Y = BASELINE - 4;
const DAY_LABEL_Y = 190;
const MIN_LABEL_SPACING = 56;
const NO_DATA_MARK = '–';
const ERROR_MARK = '!';

function valueOf(point: DailyPoint): number | undefined {
  return point.reading.status === 'ok' ? point.reading.value : undefined;
}

function isNumber(value: number | undefined): value is number {
  return value !== undefined;
}

function describeSeries({ measure, points }: MeasureSeries): string {
  const values = points.map(valueOf).filter(isNumber);
  if (values.length === 0) {
    return `${measure.title} per day: no day in the period has data.`;
  }
  const total = values.reduce((sum, value) => sum + value, 0);
  return `${measure.title} per day: ${values.length} of ${
    points.length
  } days with data, ${formatValue(total, measure.unit)} in total.`;
}

/**
 * Plain SVG bars, one slot per day. An ok day shows its value, and a zero as a
 * '0' on the baseline. A day without data keeps its slot and shows a mark on
 * the baseline instead, so it never reads as a zero.
 */
export const TemplateRunsChart = ({ series }: { series: MeasureSeries }) => {
  const theme = useTheme();
  const [containerRef, { width: containerWidth }] =
    useMeasure<HTMLDivElement>();
  const { measure, points } = series;
  if (points.length === 0) {
    return (
      <Typography variant="body2" color="textSecondary">
        No runs in this period
      </Typography>
    );
  }
  const width = Math.max(
    points.length * SLOT_MIN_WIDTH,
    Math.floor(containerWidth) || MIN_WIDTH,
  );
  const slot = width / points.length;
  const barWidth = slot * 0.6;
  const labelEvery = Math.max(1, Math.ceil(MIN_LABEL_SPACING / slot));
  const peak = Math.max(1, ...points.map(valueOf).filter(isNumber));
  const barHeight = (value: number) => ((BASELINE - PEAK_TOP) * value) / peak;
  const hasNoData = points.some(point => point.reading.status === 'no-data');
  const hasError = points.some(point => point.reading.status === 'error');

  return (
    <>
      <div ref={containerRef} style={{ overflowX: 'auto' }}>
        <svg
          role="img"
          aria-label={describeSeries(series)}
          width={width}
          height={HEIGHT}
          viewBox={`0 0 ${width} ${HEIGHT}`}
        >
          {points.map((point, index) => {
            const value = valueOf(point);
            const centre = index * slot + slot / 2;
            return (
              <g key={point.day}>
                <title>
                  {`${point.day}: ${readingDetailText(
                    point.reading,
                    measure.unit,
                  )}`}
                </title>
                {value !== undefined && value > 0 && (
                  <>
                    <rect
                      x={centre - barWidth / 2}
                      y={BASELINE - barHeight(value)}
                      width={barWidth}
                      height={barHeight(value)}
                      fill={theme.palette.primary.main}
                    />
                    <text
                      x={centre}
                      y={BASELINE - barHeight(value) - 4}
                      textAnchor="middle"
                      fontSize={11}
                      fill={theme.palette.text.primary}
                    >
                      {formatValue(value, measure.unit)}
                    </text>
                  </>
                )}
                {value === 0 && (
                  <text
                    x={centre}
                    y={MARK_Y}
                    textAnchor="middle"
                    fontSize={11}
                    fill={theme.palette.text.primary}
                  >
                    {formatValue(value, measure.unit)}
                  </text>
                )}
                {point.reading.status === 'no-data' && (
                  <text
                    x={centre}
                    y={MARK_Y}
                    textAnchor="middle"
                    fontSize={11}
                    fill={theme.palette.text.disabled}
                  >
                    {NO_DATA_MARK}
                  </text>
                )}
                {point.reading.status === 'error' && (
                  <text
                    x={centre}
                    y={MARK_Y}
                    textAnchor="middle"
                    fontSize={11}
                    fill={theme.palette.error.main}
                  >
                    {ERROR_MARK}
                  </text>
                )}
                {index % labelEvery === 0 && (
                  <text
                    x={centre}
                    y={DAY_LABEL_Y}
                    textAnchor="middle"
                    fontSize={11}
                    fill={theme.palette.text.secondary}
                  >
                    {point.day.slice(5)}
                  </text>
                )}
              </g>
            );
          })}
          <line
            x1={0}
            x2={width}
            y1={BASELINE}
            y2={BASELINE}
            stroke={theme.palette.divider}
          />
        </svg>
      </div>
      {(hasNoData || hasError) && (
        <Typography variant="caption" component="p" color="textSecondary">
          {hasNoData && (
            <span
              style={{ color: theme.palette.text.disabled, marginRight: 16 }}
            >
              {`${NO_DATA_MARK} no data for that day`}
            </span>
          )}
          {hasError && (
            <span style={{ color: theme.palette.error.main }}>
              {`${ERROR_MARK} could not read`}
            </span>
          )}
        </Typography>
      )}
    </>
  );
};
