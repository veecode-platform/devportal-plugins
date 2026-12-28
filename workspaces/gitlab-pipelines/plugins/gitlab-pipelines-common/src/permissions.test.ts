import {
  gitlabPipelinesPermissions,
  gitlabPipelinePlayPermission,
  gitlabPipelineReadAllPermission,
  RESOURCE_TYPE_GITLAB_PIPELINES_ENTITY,
} from './permissions';

describe('permissions', () => {
  it('declares the four resource permissions from ADR-009 and the read-all basic permission', () => {
    expect(gitlabPipelinesPermissions.map(p => p.name).sort()).toEqual([
      'gitlab.pipeline.cancel',
      'gitlab.pipeline.play',
      'gitlab.pipeline.read',
      'gitlab.pipeline.read.all',
      'gitlab.pipeline.trigger',
    ]);
    expect(gitlabPipelinePlayPermission.resourceType).toBe(RESOURCE_TYPE_GITLAB_PIPELINES_ENTITY);
    expect(gitlabPipelinePlayPermission.attributes.action).toBe('update');
  });

  it('declares read-all as a basic permission that only reads', () => {
    expect(gitlabPipelineReadAllPermission.name).toBe('gitlab.pipeline.read.all');
    expect(gitlabPipelineReadAllPermission.type).toBe('basic');
    expect((gitlabPipelineReadAllPermission as { resourceType?: string }).resourceType).toBeUndefined();
    expect(gitlabPipelineReadAllPermission.attributes.action).toBe('read');
  });
});
