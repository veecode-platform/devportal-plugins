import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { GitlabPipelinesContext } from '../../../context/GitlabPipelinesContext';
import { PipelineJobs } from './PipelineJobs';

const ctx = (over: Partial<any> = {}) => ({
  listJobs: jest.fn(async () => [
    { id: 6, name: 'destroy', stage: 'destroy', status: 'manual', manual: true, allowFailure: false, webUrl: 'u', startedAt: null, finishedAt: null },
    { id: 5, name: 'apply', stage: 'apply', status: 'success', manual: false, allowFailure: false, webUrl: 'u', startedAt: null, finishedAt: null },
  ]),
  playJob: jest.fn(async () => ({ id: 6, status: 'pending', manual: false })),
  retryJob: jest.fn(), cancelJob: jest.fn(),
  canPlay: true,
  canCancel: true,
  ...over,
});

describe('PipelineJobs', () => {
  it('shows a Play button only for manual jobs and sends the typed variables', async () => {
    const c = ctx();
    render(<GitlabPipelinesContext.Provider value={c as any}><PipelineJobs pipelineId={1} /></GitlabPipelinesContext.Provider>);
    await screen.findAllByText('destroy');
    expect(screen.getByText('Manual')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /play/i })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /play/i }));
    fireEvent.change(screen.getByLabelText(/key/i), { target: { value: 'CONFIRM_DESTROY' } });
    fireEvent.change(screen.getByLabelText(/value/i), { target: { value: 'yes' } });
    fireEvent.click(screen.getByRole('button', { name: /confirm|run/i }));
    await waitFor(() => expect(c.playJob).toHaveBeenCalledWith(6, [{ key: 'CONFIRM_DESTROY', value: 'yes' }]));
  });

  it('plays a manual job with no variables when Run is clicked without typing', async () => {
    const c = ctx();
    render(<GitlabPipelinesContext.Provider value={c as any}><PipelineJobs pipelineId={1} /></GitlabPipelinesContext.Provider>);
    await screen.findAllByText('destroy');
    fireEvent.click(screen.getByRole('button', { name: /play/i }));
    fireEvent.click(screen.getByRole('button', { name: /run/i }));
    await waitFor(() => expect(c.playJob).toHaveBeenCalledWith(6, []));
  });

  it('lists the jobs but offers no action button to someone who can neither play nor cancel', async () => {
    const c = ctx({ canPlay: false, canCancel: false });
    render(<GitlabPipelinesContext.Provider value={c as any}><PipelineJobs pipelineId={1} /></GitlabPipelinesContext.Provider>);
    await screen.findAllByText('destroy');
    // Header row plus the two jobs: the list is there.
    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(screen.queryByRole('button', { name: /play|retry|cancel/i })).not.toBeInTheDocument();
  });

  it.each([
    [{ canPlay: true, canCancel: false }, ['play', 'retry']],
    [{ canPlay: false, canCancel: true }, ['cancel']],
  ])('offers with %j only the buttons %j', async (can, names) => {
    const job = { stage: 'test', manual: false, allowFailure: false, webUrl: 'u', startedAt: null, finishedAt: null };
    const c = ctx({
      ...can,
      listJobs: jest.fn(async () => [
        { ...job, id: 1, name: 'approve', status: 'manual', manual: true },
        { ...job, id: 2, name: 'unit', status: 'failed' },
        { ...job, id: 3, name: 'e2e', status: 'running' },
      ]),
    });
    render(<GitlabPipelinesContext.Provider value={c as any}><PipelineJobs pipelineId={1} /></GitlabPipelinesContext.Provider>);
    await screen.findByText('approve');
    expect(screen.getAllByRole('button').map(b => b.getAttribute('aria-label'))).toEqual(names);
  });

  it('renders a job with an unsafe URL without an anchor', async () => {
    const c = ctx({
      listJobs: jest.fn(async () => [
        // eslint-disable-next-line no-script-url
        { id: 7, name: 'unsafe job', stage: 'test', status: 'success', manual: false, allowFailure: false, webUrl: 'javascript:alert(1)', startedAt: null, finishedAt: null },
      ]),
    });
    render(<GitlabPipelinesContext.Provider value={c as any}><PipelineJobs pipelineId={1} /></GitlabPipelinesContext.Provider>);

    await screen.findByText('unsafe job');
    expect(screen.queryByRole('link', { name: 'unsafe job' })).not.toBeInTheDocument();
    expect(document.querySelector('a[href="javascript:alert(1)"]')).not.toBeInTheDocument();
  });

  it('renders a job with a safe URL as a link', async () => {
    const jobName = 'deploy';
    const jobUrl = 'https://gitlab.example.com/g/box/-/jobs/7';
    const c = ctx({
      listJobs: jest.fn(async () => [
        { id: 7, name: jobName, stage: 'release', status: 'success', manual: false, allowFailure: false, webUrl: jobUrl, startedAt: null, finishedAt: null },
      ]),
    });
    render(<GitlabPipelinesContext.Provider value={c as any}><PipelineJobs pipelineId={1} /></GitlabPipelinesContext.Provider>);

    await screen.findByText(jobName);
    const jobLink = screen.getByRole('link', { name: new RegExp(`^${jobName}(?:, Opens in a new window)?$`) });
    expect(jobLink).toHaveAttribute('href', jobUrl);
  });
});
