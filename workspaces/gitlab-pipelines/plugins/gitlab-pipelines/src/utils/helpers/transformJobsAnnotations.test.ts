import { transformJobsAnnotations } from './transformJobsAnnotations';

describe('transformJobsAnnotations', () => {
  it('gives every entry of a list a neutral status', () => {
    expect(transformJobsAnnotations('Deploy:DEPLOY, NoVar')).toEqual([
      {
        id: 'Deploy',
        label: 'Deploy',
        tooltip: 'Deploy',
        var: 'DEPLOY',
        status: 'idle',
      },
      {
        id: 'NoVar',
        label: 'NoVar',
        tooltip: 'NoVar',
        var: undefined,
        status: 'idle',
      },
    ]);
  });

  it('reads only the label, the tooltip and the variable of a JSON entry', () => {
    const value = JSON.stringify([
      {
        label: 'Deploy',
        tooltip: 'Deploy to production',
        var: 'DEPLOY',
        status: 'success',
        pipelineId: 99,
      },
    ]);
    expect(transformJobsAnnotations(value)).toEqual([
      {
        id: 'Deploy',
        label: 'Deploy',
        tooltip: 'Deploy to production',
        var: 'DEPLOY',
        status: 'idle',
      },
    ]);
  });
});
