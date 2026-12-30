import { Pipeline } from "../../../utils/types";

export interface DenseTableProps  {
    /** Null while the pipelines of the selected branch are not known. */
    items: Pipeline[] | null;
    error: Error | null;
  };