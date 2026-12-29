import { render, screen } from '@testing-library/react';
import { GitlabPipelinesContext } from '../../../context/GitlabPipelinesContext';
import { PipelineActions } from './PipelineActions';

const ctx = (over: Partial<any> = {}) => ({
  runNewPipeline: jest.fn(),
  cancelPipeline: jest.fn(),
  listAllPipelines: jest.fn(async () => null),
  dispatchPipelines: jest.fn(),
  isOwner: true,
  ...over,
});

describe('PipelineActions', () => {
  it('offers Run Pipeline to the owner', () => {
    render(
      <GitlabPipelinesContext.Provider value={ctx() as any}>
        <PipelineActions status="failed" />
      </GitlabPipelinesContext.Provider>,
    );
    expect(screen.getByText('Run Pipeline')).toBeInTheDocument();
  });

  it('offers no pipeline action to a non-owner', () => {
    render(
      <GitlabPipelinesContext.Provider value={ctx({ isOwner: false }) as any}>
        <PipelineActions status="failed" />
      </GitlabPipelinesContext.Provider>,
    );
    expect(screen.queryByText('Run Pipeline')).not.toBeInTheDocument();
    expect(screen.queryByText('Cancel Pipeline')).not.toBeInTheDocument();
  });
});
