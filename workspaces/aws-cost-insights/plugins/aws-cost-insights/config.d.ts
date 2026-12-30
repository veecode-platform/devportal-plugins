export interface Config {
  aws?: {
    costInsights?: {
      /**
       * The catalog entity that is an app in the cost per app. The name of the
       * entity is the name of the app.
       */
      appEntity?: {
        /**
         * Kind of the entity. Default: System.
         * @visibility frontend
         */
        kind?: string;
        /**
         * Catalog namespace of the entity. Default: default.
         * @visibility frontend
         */
        namespace?: string;
      };
    };
  };
}
