import { render, screen } from '@testing-library/react';
import { GitlabPipelinesContext } from '../../../context/GitlabPipelinesContext';
import { GitlabPipelinesStatus } from '../../../utils/enums/GitlabPipelinesStatus';
import { JobItem } from './JobItem';

const ctx = (over: Partial<any> = {}) => ({
  runNewPipeline: jest.fn(),
  cancelPipeline: jest.fn(),
  jobsByAnnotation: [],
  dispatchJobsByAnnotation: jest.fn(),
  canTrigger: true,
  canCancel: true,
  ...over,
});

const job = {
  id: '5',
  name: 'deploy',
  variable: 'DEPLOY',
  tooltip: 'deploy',
  status: GitlabPipelinesStatus.failed,
};

describe('JobItem', () => {
  it('renders the action button for someone who can trigger a pipeline', () => {
    render(
      <GitlabPipelinesContext.Provider value={ctx() as any}>
        <JobItem {...job} />
      </GitlabPipelinesContext.Provider>,
    );
    expect(screen.getByRole('button')).toBeInTheDocument();
  });

  it('lists the job but renders no action button for someone who cannot', () => {
    render(
      <GitlabPipelinesContext.Provider
        value={ctx({ canTrigger: false }) as any}
      >
        <JobItem {...job} />
      </GitlabPipelinesContext.Provider>,
    );
    expect(screen.getByText('deploy')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
