export interface Config {
  extensions?: {
    installation?: {
      /**
       * Whether plugins can be installed, enabled, disabled and configured
       * from the marketplace. `false` refuses these changes. The catalog and
       * the stored configuration stay readable.
       * @default true
       * @visibility backend
       */
      enabled?: boolean;
      saveToSingleFile?: {
        /**
         * Path of the YAML file that receives the stored installations, for
         * the program that installs the dynamic plugins when the portal starts.
         * Without it the installations stay only in the database.
         * @visibility backend
         */
        file?: string;
      };
    };
  };
}
