// Exports of the old frontend system. No default export: the portal would load it as a second plugin.
export {
  githubWorkflowsPlugin,
  githubWorkflowsPlugin as plugin,
  // New recommended exports
  EntityGithubWorkflowsContent,
  EntityGithubWorkflowsCard,
  // Legacy exports (deprecated)
  GithubWorkflowsContent,
  GithubWorkflowsOverviewContent,
  GithubWorkflowsTabContent,
} from './plugin';
// The old dynamic plugin configuration looks up the conditions of `if` in the module of the component.
export { isGithubAvailable, isGithubWorkflowsAvailable } from './hooks';
