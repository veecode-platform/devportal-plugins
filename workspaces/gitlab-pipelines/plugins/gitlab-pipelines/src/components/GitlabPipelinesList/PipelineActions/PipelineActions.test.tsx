import { fireEvent, render, screen } from '@testing-library/react';
import { GitlabPipelinesContext } from '../../../context/GitlabPipelinesContext';
import { PipelineActions } from './PipelineActions';

const ctx = (over: Partial<any> = {}) => ({
  runNewPipeline: jest.fn(),
  cancelPipeline: jest.fn(),
  listAllPipelines: jest.fn(async () => null),
  dispatchPipelines: jest.fn(),
  canTrigger: true,
  canCancel: true,
  ...over,
});

describe('PipelineActions', () => {
  const actions = (over: Partial<any>, status: string) => (
    <GitlabPipelinesContext.Provider value={ctx(over) as any}>
      <PipelineActions status={status} />
    </GitlabPipelinesContext.Provider>
  );
  const renderActions = (over: Partial<any>, status: string) =>
    render(actions(over, status));

  it.each(['failed', 'success'])(
    'offers Run Pipeline after a %s pipeline to someone who can trigger one',
    status => {
      renderActions({ canCancel: false }, status);
      expect(screen.getByText('Run Pipeline')).toBeInTheDocument();
    },
  );

  it('offers Cancel Pipeline to someone who can cancel one', () => {
    renderActions({ canTrigger: false }, 'running');
    expect(screen.getByText('Cancel Pipeline')).toBeInTheDocument();
  });

  it.each(['failed', 'success', 'pending'])(
    'renders nothing after a %s pipeline for someone who cannot trigger one',
    status => {
      const { container } = renderActions({ canTrigger: false }, status);
      expect(container).toBeEmptyDOMElement();
    },
  );

  it('keeps the open dialog when a later permission check fails', () => {
    const { rerender } = renderActions({}, 'success');
    fireEvent.click(screen.getByText('Run Pipeline'));
    const dialog = screen.getByRole('dialog');

    rerender(actions({ canTrigger: false }, 'success'));
    expect(screen.getByRole('dialog')).toBe(dialog);
  });

  it('renders nothing during a pipeline for someone who cannot cancel one', () => {
    const { container } = renderActions({ canCancel: false }, 'running');
    expect(container).toBeEmptyDOMElement();
  });
});
