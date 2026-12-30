import { JobAnnotationProps } from '../../../utils/types';

export const addJobsAnnotation = (jobsAnnotation: JobAnnotationProps[]) =>
  ({
    type: 'ADD_JOBS_ANNOTATION',
    payload: jobsAnnotation,
  } as const);

export const removeJobAnnotation = (label: string) =>
  ({
    type: 'REMOVE_JOB_ANNOTATION',
    payload: label,
  } as const);

/** Changes only the given fields of one entry, whatever the others hold by then. */
export const updateJobAnnotation = (
  id: string,
  changes: Partial<JobAnnotationProps>,
) =>
  ({
    type: 'UPDATE_JOB_ANNOTATION',
    payload: { id, changes },
  } as const);

export type JobsAnnotationActionType = ReturnType<
  | typeof addJobsAnnotation
  | typeof removeJobAnnotation
  | typeof updateJobAnnotation
>;
