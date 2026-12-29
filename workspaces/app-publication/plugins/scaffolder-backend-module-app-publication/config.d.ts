export interface Config {
  /**
   * Reads where an app's change stands: its merge request, the default
   * branch's pipeline, the deploy job and the smoke check. Every key is optional.
   */
  appPublication?: {
    /**
     * GitLab group path under which every app's project must sit, for example
     * example-org/apps. Required. An app whose catalog entry names a project
     * outside this group is refused before the portal reads GitLab.
     * @visibility backend
     */
    projectPathPrefix: string;
    /**
     * Environments a deploy file may name. A file for any other environment is
     * treated as unreadable, and the backend log names it. Default: dev.
     * @visibility backend
     */
    environments?: string[];
    /**
     * Set to true to let whoever holds the permission app-publication.read.all
     * read the publication of every app, and not only their own. It has no
     * effect unless permission.enabled is true as well, and the policy decides
     * who holds the permission. A holder also receives the end of the output of
     * a failed job, which can show what the job printed. Default: false.
     * @visibility backend
     */
    readAll?: boolean;
    /**
     * Name of the job that deploys every piece and runs the smoke check.
     * Default: deploy.
     * @visibility backend
     */
    deployJobName?: string;
    /**
     * Artifact path of the deploy job's result file. Default: smoke-result.json.
     * @visibility backend
     */
    deployResultArtifact?: string;
    /**
     * Whether a deploy job that succeeds and leaves no result file counts as
     * published. The answer then says that the smoke check was not verified. A
     * file that is there but is not a valid result never counts.
     * Default: false.
     * @visibility backend
     */
    acceptDeployWithoutResult?: boolean;
    /**
     * Name of the merge-request job that checks platform-owned files.
     * Default: contract.
     * @visibility backend
     */
    contractJobName?: string;
    /**
     * Artifact path of that job's result file. Default: contract-result.json.
     * @visibility backend
     */
    contractResultArtifact?: string;
    /**
     * Name of the job that fails on Git conflict markers. Default: conflict-markers.
     * @visibility backend
     */
    conflictMarkersJobName?: string;
    /**
     * Name of the merge-request job that renders every piece's config with the
     * platform chart. Its refusals are named to the user, with the file to fix.
     * Default: render.
     * @visibility backend
     */
    renderJobName?: string;
    /**
     * Job names that hold `:` or `/` and may be named in a sentence, besides
     * the four job names above. A job name with one of those characters that
     * is in none of these places is returned only as untrusted data. Setting
     * this replaces the default; an empty list shows no such name.
     * Default: ["secrets:gitleaks"].
     * @visibility backend
     */
    knownJobNames?: string[];
    /**
     * Longest wait of one wait-for-app-publication call, in seconds.
     * Default 20; at most 270. Raise it to about 240 only when the MCP server
     * sends progress notifications.
     * @visibility backend
     */
    maxWaitSeconds?: number;
    /**
     * Seconds between two GitLab reads while waiting. Default 5; from 2 to 60,
     * and below maxWaitSeconds.
     * @visibility backend
     */
    pollIntervalSeconds?: number;
    /**
     * Largest result file read, in bytes. Default 65536.
     * @visibility backend
     */
    maxArtifactBytes?: number;
    /**
     * Number of final log lines returned for a failed job whose sentence points
     * to its log: a lint, build, scan, render or conflict-markers job, and any
     * other job with no fixed explanation. The lines are cleaned of the
     * runner's prefix and escape sequences, and e-mail addresses are replaced.
     * The render check searches the whole log it reads, not only these lines.
     * Default 40; from 1 to 200.
     * @visibility backend
     */
    failedJobLogLines?: number;
    /**
     * Value of `type` on the System's metadata.links that marks an
     * environment's address. Default: app-address.
     * @visibility backend
     */
    addressLinkType?: string;
    /**
     * Component annotation that holds a piece's dashboard URL.
     * Default: grafana/overview-dashboard.
     * @visibility backend
     */
    dashboardAnnotation?: string;
    /**
     * Settings of the gitlab:merge-request:auto-merge template action. Without
     * this block, and with an empty allowedProjects, the action refuses every
     * request.
     */
    autoMerge?: {
      /**
       * GitLab project paths (group/subgroup/project) whose merge requests the
       * auto-merge action may arm, written exactly as GitLab writes them, case
       * included. Absent or empty refuses every request. Default: none.
       * @visibility backend
       */
      allowedProjects?: string[];
      /**
       * When set, a request's source branch must start with one of these
       * prefixes. An empty list is refused; leave the setting out to skip the
       * check. Default: no check.
       * @visibility backend
       */
      sourceBranchPrefixes?: string[];
    };
    /**
     * Settings of the gitlab:project:add-initiator-as-maintainer template
     * action. Without this block, and with an empty allowedGroups, the action
     * refuses every request.
     */
    initiatorMaintainer?: {
      /**
       * GitLab group paths whose direct projects the action may open to the
       * person who ran the template, written exactly as GitLab writes them,
       * case included. A project in a subgroup of a listed group is refused.
       * Absent or empty refuses every request. Default: none.
       * @visibility backend
       */
      allowedGroups?: string[];
    };
    /**
     * Settings of the get-commit-checks action. Without this block, and with an
     * empty allowedGroups, the action refuses every request.
     */
    commitChecks?: {
      /**
       * GitLab group paths whose direct projects the action may read, written
       * exactly as GitLab writes them, case included. A project in a subgroup
       * of a listed group is refused. Absent or empty refuses every request.
       * Default: none.
       * @visibility backend
       */
      allowedGroups?: string[];
    };
  };
}
