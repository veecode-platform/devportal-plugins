// Exports of the old frontend system. No default export: the portal would load it as a second plugin.
export {
  gitlabPipelinesPlugin,
  gitlabPipelinesPlugin as plugin,
  GitlabJobs,
  GitlabPipelineList,
} from './plugin';
export * from './components/GitlabPipelinesList';
export * from './components/GitlabJobs';
// The old dynamic plugin configuration looks up the conditions of `if` in the module of the component.
export { isGitlabAvailable, isGitlabJobsAvailable } from './hooks';
