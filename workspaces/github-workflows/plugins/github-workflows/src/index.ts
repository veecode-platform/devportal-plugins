// Formato raiz: o plugin do front-end novo é o default export de "." (o mesmo de ./alpha, mantido);
// as exportações antigas seguem com os mesmos nomes.
export { default } from './alpha';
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
export * from './hooks';
export * from './components/GitubWorkflowsContent/GithubWorkflowsContent';
