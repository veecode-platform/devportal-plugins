import type {
  AuthService,
  BackstageCredentials,
  DiscoveryService,
  LoggerService,
} from '@backstage/backend-plugin-api';
import type { AppPieceRef } from './access';
import type { AppLogsSettings } from './config';
import { type FetchFunction, Slots, textUpTo } from './loki';

/** Each piece costs one request to Kubernetes, so the state of the others stays unknown. */
export const MAX_PIECES_READ = 10;
const TIMEOUT_MS = 10_000;
/** For one answer. The memory that an app can take is this many times the largest one. */
const MAX_READS = 2;
const MAX_BYTES = 4_194_304;
/** The annotation that names the main container of a pod. */
const DEFAULT_CONTAINER = 'kubectl.kubernetes.io/default-container';
/** A piece that is not ready after this long is not just starting. */
const START_MS = 5 * 60_000;
const REVISION = 'deployment.kubernetes.io/revision';
/** Whoever publishes an app writes the tag of its image, and it is no place for a text. */
const VERSION_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}$/;

export const CLUSTER_NOT_SET =
  'appLogs.app.kubernetesCluster is not set and several clusters may run the app';
export const CLUSTER_NOT_FOUND =
  'no cluster that the Kubernetes plugin returned has the name in appLogs.app.kubernetesCluster';

class ClusterUnknown extends Error {}

export const PIECE_STATES = [
  'running',
  'starting',
  'failing',
  'off',
  'unknown',
] as const;
export type PieceState = (typeof PIECE_STATES)[number];

/**
 * Why Kubernetes says a piece does not run. `NotReady` is a piece that runs and
 * keeps saying that it cannot answer. Any other reason is reported as `other`.
 */
export const FAILURE_REASONS = [
  'CrashLoopBackOff',
  'ImagePullBackOff',
  'ErrImagePull',
  'InvalidImageName',
  'CreateContainerConfigError',
  'CreateContainerError',
  'RunContainerError',
  'OOMKilled',
  'NotReady',
  'Error',
  'other',
] as const;
export type FailureReason = (typeof FAILURE_REASONS)[number];

/** Which container it is about, when that is not the one of the app itself. */
interface Which {
  /** A login proxy, as `proxyContainers` names it. */
  besideTheApp?: true;
  /** The name of any other one, which may be a part of the app. */
  container?: string;
}

export interface PieceStatus extends Which {
  piece: string;
  state: PieceState;
  running: number;
  wanted: number;
  restarts: number;
  /** Since when it runs without a stop. */
  startedAt?: number;
  /** The last time that it stopped by itself, and why. */
  lastStop?: { at: number; reason: FailureReason } & Which;
  /** When it was published for the first time. */
  publishedAt?: number;
  version?: string;
  /** When Kubernetes got this version, or started it again: the age of the ReplicaSet. */
  versionSince?: number;
  reason?: FailureReason;
  /** Unknown because `kubernetesCluster` does not say which cluster to read. */
  clusterUnknown?: true;
  /** The newest version does not start and an older one still answers. */
  olderVersionAnswers?: boolean;
}

interface KubernetesObject {
  metadata?: {
    name?: string;
    namespace?: string;
    uid?: string;
    creationTimestamp?: string;
    annotations?: Record<string, string>;
    ownerReferences?: Array<{ uid?: string }>;
  };
  spec?: {
    replicas?: number;
    template?: {
      metadata?: { annotations?: Record<string, string> };
      spec?: { containers?: Array<{ name?: string; image?: string }> };
    };
  };
  status?: {
    conditions?: Array<{ type?: string; status?: string }>;
    startTime?: string;
    containerStatuses?: ContainerStatus[];
    initContainerStatuses?: ContainerStatus[];
  };
}

interface ContainerStatus {
  name?: string;
  ready?: boolean;
  restartCount?: number;
  state?: {
    running?: { startedAt?: string };
    waiting?: { reason?: string };
    terminated?: Terminated;
  };
  lastState?: { terminated?: Terminated };
}

interface Terminated {
  reason?: string;
  exitCode?: number;
  finishedAt?: string;
}

export interface StateDependencies {
  now: () => number;
  auth: AuthService;
  discovery: DiscoveryService;
  fetch: FetchFunction;
  logger: LoggerService;
  settings: {
    app: ContainerRules & Pick<AppLogsSettings['app'], 'kubernetesCluster'>;
  };
}

/** Which container of a piece is the app itself. */
export type ContainerRules = Pick<
  AppLogsSettings['app'],
  'container' | 'proxyContainers'
>;

/**
 * Reads whether each piece runs, through the portal's Kubernetes plugin and
 * with the caller's own permission. Objects of another namespace are dropped,
 * because the owner can edit the selector that finds them. The pieces beyond
 * the first `MAX_PIECES_READ` come last, with the state unknown.
 */
export async function readPieces(
  deps: StateDependencies,
  pieces: AppPieceRef[],
  namespace: string | undefined,
  credentials: BackstageCredentials,
): Promise<PieceStatus[]> {
  if (!namespace) {
    return [];
  }
  const slots = new Slots(MAX_READS);
  const read = await Promise.all(
    pieces.slice(0, MAX_PIECES_READ).map(async piece => {
      try {
        const objects = await slots.run(() =>
          workloadsOf(deps, piece, namespace, credentials),
        );
        return statusOf(
          piece.name,
          objects,
          namespace,
          deps.settings.app,
          deps.now(),
        );
      } catch (error) {
        deps.logger.warn(
          `The state of ${piece.componentRef} could not be read: ${
            error instanceof Error ? error.message : 'unknown error'
          }`,
        );
        return {
          ...unknown(piece.name),
          ...(error instanceof ClusterUnknown
            ? { clusterUnknown: true as const }
            : {}),
        };
      }
    }),
  );
  return [
    ...read.sort((a, b) => a.piece.localeCompare(b.piece)),
    ...pieces.slice(MAX_PIECES_READ).map(({ name }) => unknown(name)),
  ];
}

type Workloads = Record<
  'deployments' | 'replicasets' | 'pods',
  KubernetesObject[]
>;

async function workloadsOf(
  deps: StateDependencies,
  piece: AppPieceRef,
  namespace: string,
  credentials: BackstageCredentials,
): Promise<Workloads> {
  const baseUrl = await deps.discovery.getBaseUrl('kubernetes');
  const { token } = await deps.auth.getPluginRequestToken({
    onBehalfOf: credentials,
    targetPluginId: 'kubernetes',
  });
  const response = await deps.fetch(`${baseUrl}/resources/workloads/query`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ entityRef: piece.componentRef, auth: {} }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`the Kubernetes plugin answered ${response.status}`);
  }
  const text = await textUpTo(response, MAX_BYTES);
  if (text === undefined) {
    throw new Error('the answer of the Kubernetes plugin is too large');
  }
  const { items = [] }: { items?: ClusterObjects[] } = JSON.parse(text);
  const { kubernetesCluster } = deps.settings.app;
  if (
    kubernetesCluster &&
    !items.some(({ cluster }) => cluster?.name === kubernetesCluster)
  ) {
    throw new ClusterUnknown(CLUSTER_NOT_FOUND);
  }
  // A cluster that did not list them all may hold a copy of the app too.
  const clusters = items
    .filter(({ cluster }) =>
      kubernetesCluster ? cluster?.name === kubernetesCluster : true,
    )
    .map(workloadsIn)
    .filter(
      found =>
        !found ||
        Object.values(found)
          .flat()
          .some(object => object.metadata?.namespace === namespace),
    );
  if (clusters.length > 1) {
    throw new ClusterUnknown(CLUSTER_NOT_SET);
  }
  return clusters[0] ?? { deployments: [], replicasets: [], pods: [] };
}

interface ClusterObjects {
  cluster?: { name?: string };
  resources?: Array<{ type?: string; resources?: KubernetesObject[] }>;
}

/** The plugin leaves out a type that it could not read, and keeps an empty one. */
function workloadsIn({ resources = [] }: ClusterObjects) {
  const listed = (name: string) => {
    const groups = resources.filter(({ type }) => type === name);
    return groups.length > 0
      ? groups.flatMap(group => group.resources ?? [])
      : undefined;
  };
  const deployments = listed('deployments');
  const replicasets = listed('replicasets');
  const pods = listed('pods');
  return deployments && replicasets && pods
    ? { deployments, replicasets, pods }
    : undefined;
}

export function statusOf(
  piece: string,
  workloads: Workloads,
  namespace: string,
  rules: ContainerRules,
  now: number,
): PieceStatus {
  const inNamespace = (object: KubernetesObject) =>
    object.metadata?.namespace === namespace;
  const deployments = workloads.deployments.filter(inNamespace);
  if (deployments.length !== 1) {
    return unknown(piece);
  }
  const [deployment] = deployments;
  const owned = (objects: KubernetesObject[], owner?: KubernetesObject) =>
    objects.filter(
      object =>
        inNamespace(object) &&
        owner?.metadata?.uid !== undefined &&
        object.metadata?.ownerReferences?.some(
          reference => reference.uid === owner.metadata?.uid,
        ),
    );
  const replicaSets = owned(workloads.replicasets, deployment);
  const revision = deployment.metadata?.annotations?.[REVISION];
  const current = replicaSets.find(
    set => set.metadata?.annotations?.[REVISION] === revision,
  );
  const pods = owned(workloads.pods, current);
  const olderPods = replicaSets
    .filter(set => set !== current)
    .flatMap(set => owned(workloads.pods, set));

  const wanted = deployment.spec?.replicas ?? 1;
  const running = pods.filter(isReady).length;
  const ownContainer = ownContainerOf(deployment, rules);
  const whichOf = ({ name }: ContainerStatus): Which => {
    if (!name || !ownContainer?.name || name === ownContainer.name) {
      return {};
    }
    return rules.proxyContainers.includes(name)
      ? { besideTheApp: true }
      : { container: name };
  };
  const failure =
    pods.map(pod => failureOf(pod, whichOf, now)).find(Boolean) ??
    (gaveUp(deployment) ? { reason: 'other' as const } : undefined);
  const olderVersionAnswers =
    running === 0 && wanted > 0 && olderPods.some(isReady);
  const starts = pods
    .filter(isReady)
    .map(runningSince)
    .filter((time): time is number => time !== undefined);
  const lastStop = pods
    .flatMap(pod => stopsOf(pod, whichOf))
    .sort((a, b) => b.at - a.at)
    .at(0);
  const publishedAt = millis(deployment.metadata?.creationTimestamp);
  const versionSince = millis(current?.metadata?.creationTimestamp);
  const version = versionOf(ownContainer?.image);
  const state = stateOf(wanted, running, failure !== undefined);
  return {
    piece,
    state,
    running,
    wanted,
    restarts: pods
      .flatMap(pod => pod.status?.containerStatuses ?? [])
      .reduce((sum, container) => sum + (container.restartCount ?? 0), 0),
    ...(starts.length > 0 ? { startedAt: Math.min(...starts) } : {}),
    ...(lastStop ? { lastStop } : {}),
    ...(publishedAt === undefined ? {} : { publishedAt }),
    ...(version ? { version } : {}),
    ...(versionSince === undefined ? {} : { versionSince }),
    ...(state === 'failing' ? failure : {}),
    ...(olderVersionAnswers ? { olderVersionAnswers } : {}),
  };
}

function unknown(piece: string): PieceStatus {
  return { piece, state: 'unknown', running: 0, wanted: 0, restarts: 0 };
}

function stateOf(wanted: number, running: number, failed: boolean): PieceState {
  if (wanted === 0) {
    return 'off';
  }
  if (running >= wanted) {
    return 'running';
  }
  return failed ? 'failing' : 'starting';
}

/** A Deployment that may not create its pods has none to say why. */
function gaveUp({ status }: KubernetesObject): boolean {
  return (status?.conditions ?? []).some(
    condition =>
      (condition.type === 'Progressing' && condition.status === 'False') ||
      (condition.type === 'ReplicaFailure' && condition.status === 'True'),
  );
}

function isReady(pod: KubernetesObject): boolean {
  const containers = pod.status?.containerStatuses ?? [];
  return (
    containers.length > 0 && containers.every(container => container.ready)
  );
}

/** Why a pod that is not ready failed, or undefined while it is still starting. */
function failureOf(
  pod: KubernetesObject,
  whichOf: (container: ContainerStatus) => Which,
  now: number,
): Failure | undefined {
  if (isReady(pod)) {
    return undefined;
  }
  const containers = pod.status?.containerStatuses ?? [];
  for (const container of [
    ...(pod.status?.initContainerStatuses ?? []),
    ...containers,
  ]) {
    const reason = reasonOf(container);
    if (reason) {
      return {
        reason,
        ...(containers.includes(container) ? whichOf(container) : {}),
      };
    }
  }
  const since = runningSince(pod) ?? millis(pod.metadata?.creationTimestamp);
  if (since === undefined || now - since <= START_MS) {
    return undefined;
  }
  if (!containers.some(({ state }) => state?.running)) {
    return { reason: 'other' };
  }
  // The app itself comes first, then what may be a part of it.
  const late = containers.filter(({ ready }) => !ready).map(whichOf);
  return {
    reason: 'NotReady',
    ...(late.find(which => !which.besideTheApp && !which.container) ??
      late.find(which => which.container) ??
      late[0]),
  };
}

type Failure = Required<Pick<PieceStatus, 'reason'>> & Which;

function reasonOf({
  ready,
  state,
  lastState,
}: ContainerStatus): FailureReason | undefined {
  const waiting = state?.waiting?.reason;
  const ended = state?.terminated;
  const before = lastState?.terminated;
  if (waiting === 'CrashLoopBackOff') {
    return before?.reason === 'OOMKilled' ? 'OOMKilled' : waiting;
  }
  if (waiting && !['ContainerCreating', 'PodInitializing'].includes(waiting)) {
    return knownReason(waiting);
  }
  if (ended && ended.exitCode !== 0) {
    return knownReason(ended.reason ?? 'Error');
  }
  // Between two attempts, a piece that keeps failing runs for a moment.
  if (!ready && before && before.exitCode !== 0) {
    return knownReason(before.reason ?? 'Error');
  }
  return undefined;
}

/** Since when every container of the pod runs without a stop. */
function runningSince(pod: KubernetesObject): number | undefined {
  const starts = (pod.status?.containerStatuses ?? [])
    .map(({ state }) => millis(state?.running?.startedAt))
    .filter(time => time !== undefined);
  return starts.length > 0
    ? Math.max(...starts)
    : millis(pod.status?.startTime);
}

/** The last time that each container of the pod stopped. */
function stopsOf(
  pod: KubernetesObject,
  whichOf: (container: ContainerStatus) => Which,
): NonNullable<PieceStatus['lastStop']>[] {
  return (pod.status?.containerStatuses ?? []).flatMap(container => {
    const stop = container.lastState?.terminated;
    const at = millis(stop?.finishedAt);
    if (!stop || at === undefined) {
      return [];
    }
    const reason = knownReason(stop.reason ?? 'Error');
    return [{ at, reason, ...whichOf(container) }];
  });
}

function knownReason(reason: string): FailureReason {
  return FAILURE_REASONS.find(known => known === reason) ?? 'other';
}

/** The container that the configuration or the piece names, or the first one that is no login proxy. */
function ownContainerOf(deployment: KubernetesObject, rules: ContainerRules) {
  const template = deployment.spec?.template;
  const containers = template?.spec?.containers ?? [];
  const named = (name: string | undefined) =>
    name === undefined
      ? undefined
      : containers.find(container => container.name === name);
  return (
    named(rules.container) ??
    named(template?.metadata?.annotations?.[DEFAULT_CONTAINER]) ??
    containers.find(({ name = '' }) => !rules.proxyContainers.includes(name)) ??
    containers.at(0)
  );
}

/** The tag of an image. */
function versionOf(image: string | undefined): string | undefined {
  const tag = image?.split('@', 1)[0].match(/:([^:/]+)$/)?.[1];
  return tag && VERSION_PATTERN.test(tag) ? tag : undefined;
}

function millis(time: string | undefined): number | undefined {
  const value = time ? Date.parse(time) : NaN;
  return Number.isNaN(value) ? undefined : value;
}
