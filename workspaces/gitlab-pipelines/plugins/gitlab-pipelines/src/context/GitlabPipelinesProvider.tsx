import React from 'react';
import { errorApiRef, useApi } from '@backstage/core-plugin-api';
import { useEntity, useEntityOwnership } from '@backstage/plugin-catalog-react';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  gitlabPipelineCancelPermission,
  gitlabPipelinePlayPermission,
  gitlabPipelineTriggerPermission,
  PipelineVariable,
  TeardownOperationDto,
} from '@veecode-platform/gitlab-pipelines-common';
import { GitlabPipelinesContext } from './GitlabPipelinesContext';
import { Job, Pipeline } from '../utils/types';
import { gitlabPipelinesApiRef } from '../api';
import { useEntityAnnotations } from '../hooks';
import {
  addLatestPipeline,
  addPipelines,
  initialJobsAnnotationState,
  initialLatestPipelineState,
  initialPipelinesState,
  JobsAnnotationReducer,
  LatestPipelineReducer,
  PipelinesReducer,
  removeLatestPipeline,
} from './state';

interface GitlabPipelinesProviderProps {
  children: React.ReactNode;
}

export const GitlabPipelinesProvider: React.FC<
  GitlabPipelinesProviderProps
> = ({ children }) => {
  const [branch, setBranch] = React.useState<string>('');
  // The branch selected now. A request compares it with the branch it was made for.
  const selectedBranch = React.useRef(branch);
  const [pipelineListState, dispatchPipelines] = React.useReducer(
    PipelinesReducer,
    initialPipelinesState,
  );
  const [pipelineListError, setPipelineListError] =
    React.useState<Error | null>(null);
  const [latestPipelineState, dispachLatestPipeline] = React.useReducer(
    LatestPipelineReducer,
    initialLatestPipelineState,
  );
  const [jobsByAnnotation, dispatchJobsByAnnotation] = React.useReducer(
    JobsAnnotationReducer,
    initialJobsAnnotationState,
  );
  const { entity } = useEntity();
  const { isOwnedEntity } = useEntityOwnership();
  const isOwner = isOwnedEntity(entity);
  const { projectName, entityRef, jobsAnnotations } =
    useEntityAnnotations(entity);
  const { allowed: triggerAllowed } = usePermission({
    permission: gitlabPipelineTriggerPermission,
    resourceRef: entityRef,
  });
  const { allowed: playAllowed } = usePermission({
    permission: gitlabPipelinePlayPermission,
    resourceRef: entityRef,
  });
  const { allowed: cancelAllowed } = usePermission({
    permission: gitlabPipelineCancelPermission,
    resourceRef: entityRef,
  });
  const api = useApi(gitlabPipelinesApiRef);
  const errorApi = useApi(errorApiRef);

  const showLatestPipeline = (pipeline: Pipeline | undefined) =>
    dispachLatestPipeline(
      pipeline ? addLatestPipeline(pipeline) : removeLatestPipeline(),
    );

  const showPipelines = (
    pipelines: Pipeline[] | null,
    error: Error | null = null,
  ) => {
    setPipelineListError(error);
    dispatchPipelines(addPipelines(pipelines));
    showLatestPipeline(pipelines?.[0]);
  };

  const setBranchState = (branchName: string) => {
    if (branchName === selectedBranch.current) return;
    selectedBranch.current = branchName;
    setBranch(branchName);
    showPipelines(null);
  };

  const listAllPipelines = async (): Promise<Pipeline[] | null> => {
    try {
      const pipelines = await api.listPipelines(entityRef, branch);
      if (branch !== selectedBranch.current) return null;
      showPipelines(pipelines);
      return pipelines.length > 0 ? pipelines : null;
    } catch (e: any) {
      if (branch !== selectedBranch.current) return null;
      showPipelines(null, e);
      errorApi.post(e);
      return null;
    }
  };

  const latestPipeline = async (): Promise<Pipeline | null> => {
    try {
      const pipelines = await api.listPipelines(entityRef, branch);
      if (branch !== selectedBranch.current) return null;
      showLatestPipeline(pipelines[0]);
      return pipelines[0] ?? null;
    } catch (e: any) {
      if (branch !== selectedBranch.current) return null;
      showLatestPipeline(undefined);
      errorApi.post(e);
      return null;
    }
  };

  const runNewPipeline = async (
    variables: PipelineVariable[],
  ): Promise<Pipeline | null> => {
    try {
      const response = await api.createPipeline(entityRef, branch, variables);
      if (response.status === 'created' && branch === selectedBranch.current) {
        dispachLatestPipeline(addLatestPipeline(response));
        // Not awaited: the pipeline exists, whatever the list answers.
        listAllPipelines();
      }
      return response;
    } catch (e: any) {
      errorApi.post(e);
      return null;
    }
  };

  const getPipeline = async (
    pipelineId: number,
    options?: { silent?: boolean },
  ): Promise<Pipeline | null> => {
    try {
      return await api.getPipeline(entityRef, pipelineId);
    } catch (e: any) {
      if (!options?.silent) errorApi.post(e);
      return null;
    }
  };

  const retryPipeline = async (): Promise<void> => {
    try {
      const pipelineId = latestPipelineState?.id;
      if (pipelineId === undefined) return;
      const response = await api.retryPipeline(entityRef, pipelineId);
      if (response.id && branch === selectedBranch.current) {
        dispachLatestPipeline(addLatestPipeline(response));
        await listAllPipelines();
      }
    } catch (e: any) {
      errorApi.post(e);
    }
  };

  const cancelPipeline = async (
    pipelineId: number | undefined = latestPipelineState?.id,
  ): Promise<Pipeline | null> => {
    try {
      if (pipelineId === undefined) return null;
      const response = await api.cancelPipeline(entityRef, pipelineId);
      if (response.id && branch === selectedBranch.current) {
        dispachLatestPipeline(addLatestPipeline(response));
        // Not awaited: the pipeline is canceled, whatever the list answers.
        listAllPipelines();
      }
      return response;
    } catch (e: any) {
      errorApi.post(e);
      return null;
    }
  };

  const listJobs = async (pipelineId: number): Promise<Job[]> => {
    try {
      return await api.listJobs(entityRef, pipelineId);
    } catch (e: any) {
      errorApi.post(e);
      return [];
    }
  };

  const playJob = async (
    jobId: number,
    variables: PipelineVariable[],
  ): Promise<Job | null> => {
    try {
      return await api.playJob(entityRef, jobId, variables);
    } catch (e: any) {
      errorApi.post(e);
      return null;
    }
  };

  const cancelJob = async (jobId: number): Promise<Job | null> => {
    try {
      return await api.cancelJob(entityRef, jobId);
    } catch (e: any) {
      errorApi.post(e);
      return null;
    }
  };

  const retryJob = async (jobId: number): Promise<Job | null> => {
    try {
      return await api.retryJob(entityRef, jobId);
    } catch (e: any) {
      errorApi.post(e);
      return null;
    }
  };

  const listTeardowns = async (): Promise<TeardownOperationDto[]> => {
    try {
      return await api.listTeardowns(entityRef);
    } catch (e: any) {
      errorApi.post(e);
      return [];
    }
  };

  return (
    <GitlabPipelinesContext.Provider
      value={{
        branch,
        jobsAnnotations,
        projectName,
        entityRef,
        entity,
        canTrigger: isOwner && triggerAllowed,
        canPlay: isOwner && playAllowed,
        canCancel: isOwner && cancelAllowed,
        setBranchState,
        listAllPipelines,
        pipelineListState,
        pipelineListError,
        dispatchPipelines,
        latestPipeline,
        latestPipelineState,
        dispachLatestPipeline,
        runNewPipeline,
        getPipeline,
        retryPipeline,
        cancelPipeline,
        listJobs,
        jobsByAnnotation,
        dispatchJobsByAnnotation,
        playJob,
        cancelJob,
        retryJob,
        listTeardowns,
      }}
    >
      {children}
    </GitlabPipelinesContext.Provider>
  );
};

export const useGitlabPipelinesContext = () =>
  React.useContext(GitlabPipelinesContext);
