import { render } from '@testing-library/react';
import { GitlabPipelinesContext } from '../../../context/GitlabPipelinesContext';
import { JobActions } from './JobActions';

const ctx = (over: Partial<any> = {}) => ({
  runNewPipeline: jest.fn(),
  cancelPipeline: jest.fn(),
  jobsByAnnotation: [],
  dispatchJobsByAnnotation: jest.fn(),
  isOwner: true,
  ...over,
});

describe('JobActions', () => {
  it('renders the run control for the owner', () => {
    const { container } = render(
      <GitlabPipelinesContext.Provider value={ctx() as any}>
        <JobActions id="1" variable="DEPLOY" status="failed" />
      </GitlabPipelinesContext.Provider>,
    );
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('renders no run or stop control for a non-owner', () => {
    const { container } = render(
      <GitlabPipelinesContext.Provider value={ctx({ isOwner: false }) as any}>
        <JobActions id="1" variable="DEPLOY" status="failed" />
      </GitlabPipelinesContext.Provider>,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
