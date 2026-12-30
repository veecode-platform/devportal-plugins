import { renderInTestApp } from '@backstage/test-utils';
import { screen } from '@testing-library/react';
import { WorkFlowStatus } from './WorkFlowStatus';

describe('WorkFlowStatus', () => {
  it.each([
    ['success', 'Completed'],
    ['failure', 'Error'],
    ['startup_failure', 'Error'],
    ['cancelled', 'Aborted'],
    ['skipped', 'Skipped'],
    ['timed_out', 'Timed out'],
    ['action_required', 'Action required'],
    ['stale', 'Stale'],
    ['neutral', 'Neutral'],
    ['default', 'Run Workflow'],
  ])(
    'labels a completed run with the conclusion %s as %s',
    async (conclusion, label) => {
      await renderInTestApp(
        <WorkFlowStatus status="completed" conclusion={conclusion} />,
      );

      expect(screen.getByText(label)).toBeInTheDocument();
    },
  );
});
