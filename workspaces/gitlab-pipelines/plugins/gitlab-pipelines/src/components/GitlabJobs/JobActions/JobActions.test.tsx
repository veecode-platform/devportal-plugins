import { render, screen } from '@testing-library/react';
import { GitlabPipelinesContext } from '../../../context/GitlabPipelinesContext';
import { JobActions } from './JobActions';

const ctx = (over: Partial<any> = {}) => ({
  runNewPipeline: jest.fn(),
  getPipeline: jest.fn(async () => null),
  cancelPipeline: jest.fn(),
  jobsByAnnotation: [],
  dispatchJobsByAnnotation: jest.fn(),
  canTrigger: true,
  canCancel: true,
  ...over,
});

describe('JobActions', () => {
  const renderActions = (over: Partial<any>, status: string) =>
    render(
      <GitlabPipelinesContext.Provider value={ctx(over) as any}>
        <JobActions id="1" variable="DEPLOY" status={status} />
      </GitlabPipelinesContext.Provider>,
    );
  // The entry started pipeline 7.
  const started = { jobsByAnnotation: [{ id: '1', pipelineId: 7 }] };

  it('renders Run for someone who can trigger a pipeline', () => {
    renderActions({ canCancel: false }, 'failed');
    expect(screen.getByRole('button')).toBeInTheDocument();
    expect(screen.getByTitle('Run')).toBeInTheDocument();
  });

  it('renders nothing in place of Run for someone who cannot trigger one', () => {
    const { container } = renderActions({ canTrigger: false }, 'failed');
    expect(container).toBeEmptyDOMElement();
  });

  it('renders Stop for someone who can cancel a pipeline', () => {
    renderActions({ ...started, canTrigger: false }, 'running');
    expect(screen.getByRole('button')).toBeInTheDocument();
    expect(screen.getByTitle('Stop')).toBeInTheDocument();
  });

  it('renders nothing in place of Stop for someone who cannot cancel one, and still reads the pipeline', () => {
    const getPipeline = jest.fn(async () => null);
    const { container } = renderActions(
      { ...started, getPipeline, canCancel: false },
      'running',
    );
    expect(container).toBeEmptyDOMElement();
    expect(getPipeline).toHaveBeenCalledWith(7, { silent: false });
  });
});
