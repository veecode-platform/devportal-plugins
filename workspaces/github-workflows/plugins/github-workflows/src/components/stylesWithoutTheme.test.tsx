import { render, screen } from '@testing-library/react';
import { useWorkflowDetailsStyles } from './GitubWorkflowsContent/WorkflowsDetails/styles';
import { useWorkflowItemStyles } from './GitubWorkflowsContent/WorkFlowsCards/WorkFlowItem/styles';
import { useModalStyles } from './ModalComponent/styles';

// Some portals give @mui/styles an empty theme.
describe('styles without a theme', () => {
  it.each([
    ['the details of a run', useWorkflowDetailsStyles],
    ['the parameters dialog', useModalStyles],
    ['a workflow of the card', useWorkflowItemStyles],
  ])('renders %s', (_name, useStyles: () => Record<string, string>) => {
    const Probe = () => <p className={Object.values(useStyles())[0]}>content</p>;
    render(<Probe />);
    expect(screen.getByText('content')).toBeInTheDocument();
  });
});
