import { githubWorkflowsPermissions } from './permissions';

describe('permissions', () => {
  it('keeps the names and actions that permission policies refer to', () => {
    expect(
      githubWorkflowsPermissions.map(p => [p.name, p.attributes.action]),
    ).toEqual([
      ['github.workflow.read', 'read'],
      ['github.workflow.run', 'create'],
      ['github.workflow.cancel', 'delete'],
      ['github.workflow.logs.read', 'read'],
    ]);
  });
});
