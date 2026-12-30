import { createContext } from 'react';
import { Entity } from '@backstage/catalog-model';
import {
  PipelineVariable,
  TeardownOperationDto,
} from '@veecode-platform/gitlab-pipelines-common';
import { Job, JobAnnotationProps, Pipeline } from '../utils/types';
import {
  JobsAnnotationActionType,
  LatestPipelinesActionType,
  PipelinesActionType,
} from './state';

export type GitlabPipelinesContextType = {
  branch: string | null;
  jobsAnnotations: JobAnnotationProps[] | null;
  projectName: string;
  entityRef: string;
  entity: Entity;
  // The signed-in user owns the entity and holds the permission that the backend
  // checks: to create a pipeline, to play or retry a job, and to cancel either.
  // The backend refuses anyone else, so the UI offers them no button.
  canTrigger: boolean;
  canPlay: boolean;
  canCancel: boolean;
  setBranchState: (branch: string) => void;
  listAllPipelines: () => Promise<Pipeline[] | null>;
  /** The pipelines of the selected branch. Null until its list is read. */
  pipelineListState: Pipeline[] | null;
  /** Why the last read of the list failed. Null when it did not. */
  pipelineListError: Error | null;
  dispatchPipelines: React.Dispatch<PipelinesActionType>;
  latestPipeline: () => Promise<Pipeline | null>;
  /** The latest pipeline of the selected branch. Null when none is known. */
  latestPipelineState: Pipeline | null;
  dispachLatestPipeline: React.Dispatch<LatestPipelinesActionType>;
  /** The created pipeline, or null when GitLab did not create it. */
  runNewPipeline: (variables: PipelineVariable[]) => Promise<Pipeline | null>;
  /** One pipeline, or null when it cannot be read. `silent` leaves the error out. */
  getPipeline: (
    pipelineId: number,
    options?: { silent?: boolean },
  ) => Promise<Pipeline | null>;
  retryPipeline: () => Promise<void>;
  /** Cancels the given pipeline, or the latest one. Null when GitLab did not cancel it. */
  cancelPipeline: (pipelineId?: number) => Promise<Pipeline | null>;
  listJobs: (pipelineId: number) => Promise<Job[]>;
  jobsByAnnotation: JobAnnotationProps[] | null;
  dispatchJobsByAnnotation: React.Dispatch<JobsAnnotationActionType>;
  playJob: (
    jobId: number,
    variables: PipelineVariable[],
  ) => Promise<Job | null>;
  cancelJob: (jobId: number) => Promise<Job | null>;
  retryJob: (jobId: number) => Promise<Job | null>;
  listTeardowns: () => Promise<TeardownOperationDto[]>;
};

export const GitlabPipelinesContext = createContext<GitlabPipelinesContextType>(
  null!,
);
