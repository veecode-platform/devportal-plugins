/**
 * Frontend module for the Kubernetes plugin (new frontend system).
 *
 * Registers `veecodeauth` as a server-side Kubernetes auth provider, the
 * frontend counterpart of the `veecodeauth` strategy registered by
 * `@veecode-platform/plugin-kubernetes-backend-module-getsecret`.
 *
 * @packageDocumentation
 */

export { veecodeKubernetesAuthModule as default } from './module';
export {
  veecodeKubernetesAuthModule,
  VeecodeKubernetesAuthProviders,
  VEECODE_AUTH_PROVIDER,
} from './module';
