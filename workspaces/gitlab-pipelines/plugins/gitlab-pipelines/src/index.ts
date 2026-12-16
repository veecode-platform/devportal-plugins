// Formato raiz: o plugin do front-end novo é o default export de "."; o antigo segue com os mesmos nomes.
export { default } from './nfs';
export {
  gitlabPipelinesPlugin,
  gitlabPipelinesPlugin as plugin,
  GitlabJobs,
  GitlabPipelineList,
} from './plugin';
export * from './hooks';
export * from './components/GitlabPipelinesList';
export * from './components/GitlabJobs';
