export interface Config {
  /**
   * Reads the logs of a published app for its owner. The plugin checks this
   * block when it starts: with a missing value, or one that it does not accept,
   * it registers no action and says why in its log. A value of another type than
   * the one given here, such as a word in `cacheSeconds`, stops the whole portal
   * instead. The plugin itself checks the keys whose type is `unknown` here.
   */
  appLogs?: {
    /** Where the logs are. */
    loki?: {
      /**
       * Address of Loki, for example http://loki.example.internal:3100, with no
       * user and no password: those go in `headers`. Required.
       * @visibility backend
       */
      baseUrl?: string;
      /**
       * Headers sent with each query, for a Loki that asks for a password or a tenant.
       * @deepVisibility secret
       */
      headers?: unknown;
      /**
       * Queries that may run at the same time, for all the people together. Default: 2.
       * @visibility backend
       */
      maxConcurrentQueries?: number;
      /**
       * Longest wait for one query, in seconds. Default: 20.
       * @visibility backend
       */
      timeoutSeconds?: number;
      /**
       * Largest answer read from Loki, in bytes. Default: 4194304.
       * @visibility backend
       */
      maxResponseBytes?: number;
    };
    /**
     * Which logs are an app's own. An app is one entity of the catalog, and
     * `{app}` stands for its name. The plugin reads one environment of each app.
     */
    app?: {
      /**
       * Kind of the entity that is an app: System, whose pieces are the
       * Components that are part of it, or Component, which is its own only
       * piece. Default: System.
       * @visibility backend
       */
      entityKind?: string;
      /**
       * Catalog namespace of the apps. Default: default.
       * @visibility backend
       */
      entityNamespace?: string;
      /**
       * Address of the folder or repository that an app's catalog file must
       * come from, for example https://gitlab.example.com/example-org/apps/{app}/-/blob/main/.
       * The catalog records where it read each entity, so nobody can claim the
       * name of another app. End the address with the main branch, because who
       * may propose a change can write a file in any other one. Where the
       * branch is in the query, write the whole query: an entity whose address
       * has another one is refused. It is one address, so apps spread over
       * several groups are not covered yet. Required.
       * @visibility backend
       */
      location?: string;
      /**
       * Loki labels that select the app's lines, for example
       * namespace: '{app}'. One value must hold `{app}`. Required.
       * @visibility backend
       */
      labels?: unknown;
      /**
       * Label that names the piece of the app. Its value must be the name of
       * the piece's Component in the catalog. For a line without this label,
       * the answer says that the piece is not known. Default: app.
       * @visibility backend
       */
      pieceLabel?: string;
      /**
       * Label that names the container. A line without it may be one that a
       * visitor made the login proxy write, so it is judged only when it is in
       * a format of the login proxy or of the error log of nginx, or when
       * `proxyContainers` is empty. Default: container.
       * @visibility backend
       */
      containerLabel?: string;
      /**
       * Name of the container that is the app itself, in a pod with several.
       * Default: the one in the annotation
       * kubectl.kubernetes.io/default-container, or else the first that is not
       * in proxyContainers.
       * @visibility backend
       */
      container?: string;
      /**
       * Containers that hold oauth2-proxy. A line there in no format of
       * oauth2-proxy is text that a visitor sent, and no rule reads it as
       * something the app says. When one of them fails, the answer says that it
       * is the login proxy, and it names any other container that is not the
       * app itself. Set it to [] when no app has a login proxy.
       * Default: ['oauth2-proxy'].
       * @visibility backend
       */
      proxyContainers?: unknown;
      /**
       * Start of the paths that the login proxy answers itself, with a slash at
       * both ends. A failure there is one of the sign-in. Default: /oauth2/.
       * @visibility backend
       */
      signInPath?: string;
      /**
       * Set to true when the tag of an image is the commit it was built from.
       * The answer then says to compare it with the last commit before the
       * code is changed. Default: false.
       * @visibility backend
       */
      versionIsCommit?: boolean;
      /**
       * Label that names the pod. Without it, the stacks that two copies of a
       * piece write at the same moment may mix. Default: pod.
       * @visibility backend
       */
      podLabel?: string;
      /**
       * Kubernetes namespace of the app, for example '{app}'. It must hold
       * `{app}`: in a namespace that apps share, nothing says whose a workload
       * is. The plugin reads whether the app runs through the portal's
       * Kubernetes plugin. Without this key, the state is unknown.
       * @visibility backend
       */
      kubernetesNamespace?: string;
      /**
       * Name of the cluster where the apps run, as in the portal's Kubernetes
       * plugin. Needed when that plugin reads more than one: a copy of the app
       * in another cluster makes the state unknown without this key, and so
       * does a name that no cluster has.
       * @visibility backend
       */
      kubernetesCluster?: string;
    };
    /**
     * Set to true to let whoever holds the permission app-logs.read.all read
     * every app, and not only their own. A policy that allows everything also
     * allows this permission, so it has no effect without this key. The key
     * has no effect unless permission.enabled is true. Default: false.
     * @visibility backend
     */
    readAll?: boolean;
    /**
     * Regular expressions of the paths of health checks, each for a whole path.
     * Each one starts with a slash. A request to one is never the use of a
     * person. One that ends with 500 or more is shown as unhealthy when the app
     * wrote it, and as unreachable when a proxy did. One with a status from 400
     * to 499 is shown as a refusal. A request of the kubelet counts as a health
     * check on any path. Default: /health, /healthz, /ready, /readyz, /livez,
     * /ping, /metrics, /oauth2/ready, /oauth2/ping and the ones of Spring Boot.
     * @visibility backend
     */
    healthPaths?: unknown;
    /**
     * Regular expressions (RE2) of the lines of health checks that passed. Loki
     * counts them to know when logs are missing, and they are not shown.
     * Begin each one with ^ and what the server writes first, because a message
     * of the app that matches is not read either. Default: the lines of
     * pino-http and oauth2-proxy for healthPaths, with status 2xx. For nginx,
     * for example: '^[0-9a-f.:]+ - [^"]*"GET /healthz HTTP/[0-9.]+" 2[0-9][0-9] '.
     * With [], none is counted, and the answer cannot tell whether logs are
     * missing.
     * @visibility backend
     */
    healthChecks?: unknown;
    /**
     * Regular expressions of lines that say nothing about the app, some of
     * which look like a failure. They are counted and not shown. They run over
     * what the line says: its message, its error and its logger, and never the
     * request or the frames of a stack. A message may quote what a visitor
     * sent, so write whole phrases: a word that a visitor can type would hide a
     * failure. Setting this replaces the default: telemetry agents and the
     * housekeeping lines of oauth2-proxy.
     * @visibility backend
     */
    noise?: unknown;
    /**
     * Regular expressions (RE2) of lines that say that the app failed to start.
     * They run over the same parts of a line as `noise`, and never over a line
     * whose level is information or a warning. In a line that belongs to a
     * request they tell of an error of the app, because an app that answers has
     * started. Write whole phrases here too.
     * Setting this replaces the default: 'APPLICATION FAILED TO START',
     * 'listen EADDRINUSE: address already in use' and "Cannot find module '".
     * @visibility backend
     */
    startFailures?: unknown;
    /**
     * Regular expressions (RE2) of lines that say that the app failed, for a format
     * that the plugin does not know. They run over the same parts of a line as
     * `noise`, and never over a line of a proxy. Default: none.
     * @visibility backend
     */
    failures?: unknown;
    /**
     * Texts that mark a stack frame of the app's own code, for example
     * com.example.shop or /srv/shop/. Default: any frame that is not of a library.
     * @visibility backend
     */
    ownCode?: unknown;
    /**
     * More values to mask, as a list of name and pattern. The credentials and
     * e-mail addresses that the plugin recognizes are masked without this key.
     * The README lists what it does not recognize.
     * @visibility backend
     */
    redact?: unknown;
    /**
     * More words that name a credential in a log, such as contraseña. The value
     * after one is masked, also when the name goes on with an English ending
     * such as _old or _prod. Only English names are known without this key.
     * @visibility backend
     */
    secretNames?: unknown;
    /**
     * More words of the messages about a credential, such as "es" and
     * "requerida". A value made only of such words is a message and is shown.
     * @visibility backend
     */
    messageWords?: unknown;
    /**
     * Who can help the person with what is not in the app's code. It completes
     * sentences such as "the person can ask the operations group". Default:
     * whoever runs this portal.
     * @visibility backend
     */
    supportContact?: string;
    /**
     * For how long Loki keeps the logs, in hours: the same as its
     * retention_period. Without this key, the answer cannot say that a period
     * is too old.
     * @visibility backend
     */
    retentionHours?: number;
    /**
     * Time zone of the times in the answer, and of a time with no offset.
     * Default: UTC.
     * @visibility backend
     */
    timeZone?: string;
    /**
     * When the apps are on, if they are switched off by the clock: days
     * (mon to sun), from and to (HH:mm, on the same day), in timeZone. One
     * schedule is for every app.
     * @visibility backend
     */
    schedule?: unknown;
    /**
     * A request that takes this long counts as slow. Default: 3.
     * @visibility backend
     */
    slowRequestSeconds?: number;
    /**
     * For how long an answer is reused for the same question. Default: 30.
     * @visibility backend
     */
    cacheSeconds?: number;
  };
}
