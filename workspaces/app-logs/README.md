# App logs

A backend plugin that lets the owner of a published app ask an AI assistant, connected to the portal's MCP server, why
the app fails. It adds one action to the actions registry, `get-app-logs`. The MCP server lists it as the tool
`app-logs.get-app-logs`, which some clients, such as Claude Code, show as `app-logs_get-app-logs`.

The caller passes the app's name. The plugin checks that the person owns the app, reads its logs from Grafana Loki and
its state from the portal's Kubernetes plugin, and returns the failures grouped, what people did in the app, the newest
lines and one next step.

## What it returns

| Field                       | What it says                                                                                                                                                                                                    |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stateNow`, `pieces`        | Whether each piece runs now, its version, why it does not start, and when it last stopped by itself                                                                                                             |
| `problems`                  | Failures, grouped by kind                                                                                                                                                                                       |
| `requests`                  | What people did, by route and status, with the slowest time                                                                                                                                                     |
| `untrustedLines`            | The newest lines, without page loads and health checks                                                                                                                                                          |
| `silences`, `otherSilences` | Periods of 20 minutes or more with no logs, of the app or of one piece, with the reason: `off_by_schedule`, `not_published_yet`, `collection_gap` or `unknown`. The newest 50 are listed and the others counted |
| `leftOut`, `hidden`         | How many lines were counted and not shown, and how many values were masked                                                                                                                                      |
| `nextStep`                  | What to do or to say now. It never holds text of a log                                                                                                                                                          |

In a `collection_gap`, no line arrived and the container did not restart: the lines may be lost or never written.

The kinds of problem, and what each one leads to:

| Kind              | What happened                                                         | Next step                               |
| ----------------- | --------------------------------------------------------------------- | --------------------------------------- |
| `did_not_start`   | A version failed to start                                             | The code, or the service it needs       |
| `app_error`       | The app failed                                                        | The code                                |
| `unhealthy`       | The app itself answered a health check with 500 or more               | The other problems of that time         |
| `unreachable`     | The piece that answers was away, or took so long that the person left | A restart, a publication, the schedule  |
| `sign_in_down`    | The sign-in itself failed                                             | The support contact, if it goes on      |
| `refused_request` | A request ended with a status from 400 to 499                         | Only if it matches what the person says |
| `sign_in`         | The login proxy refused a sign-in, or a web server wrote a 401        | Only if it matches what the person says |

The lines of one failure count once. The trace id joins them, or the same request in the log of each piece. An error with
neither is joined to a failed request only when both happen within 300 ms and no other pairing would give another
answer. Otherwise it has the route that its own line names, with no status, or no route at all. When one request ends
with several errors, each one is listed with that route.

An error may hold the status that another service answered, such as a 404 of a partner. It counts as a `refused_request`
only when the request that its line or its trace id names ended with that status. Without a trace id, other requests with
the same method and path count too: when one of them failed within 3 seconds of the error, or ended in any other way within
30 ms, nothing says which one the error is about. In every other case it is an `app_error`.

The answer does not say whether anybody used the app. It says how many requests it read, and an app may write none.

## Who may read

- The person who owns the app in the catalog, directly or through a group.
- Who holds the permission `app-logs.read.all`, which reads every app, when `appLogs.readAll` is true. The key is false by
  default, because a portal whose policy allows everything would give this permission to everyone. The plugin also ignores
  the permission when `permission.enabled` is not true, and the portal's log says so at the start. An RBAC policy grants it
  like this:

  ```csv
  p, role:default/support, app-logs.read.all, read, allow
  ```

The logs of an app are found by its name. An entity counts as the app only when the catalog read it from the place that
`appLogs.app.location` gives for that name, so nobody reads the logs of another app by taking its name. End that address
with the main branch. Otherwise, who may propose a change to an app can declare another owner in a branch.

That place is the annotation `backstage.io/managed-by-location`, which is as good as the entity provider behind it. The
catalog writes the annotation itself for each entity that it reads from a file. That is the case for `catalog.locations`,
for the page that registers a component, and for a discovery provider that gives the catalog the addresses of files. A
provider that hands over whole entities keeps the annotation that they came with. Use one only if nobody but the
provider can write that field.

Each reading, and each refusal, writes an audit event with who, which app, and whether as its owner. By default the portal
writes these events in its own log, so whoever reads that log sees them.

## Requirements

- **Grafana Loki 3.0 or later** with the logs of the apps, reachable from the portal. The collector must store the line as
  the container wrote it, without a wrapper such as `{"log": "..."}` or the prefix of the container runtime.
- **Three labels in Loki**, for the piece, the container and the pod of each line. `pieceLabel`, `containerLabel` and
  `podLabel` name them. When lines come without one of them, the portal's log has one warning with the key to set. Without
  the piece, the answer says that it is not known. Without the container, nothing tells a line of the app from one that a
  visitor made the login proxy write, so only the lines in a format of the login proxy or of the error log of nginx are
  judged, and the answer says that errors of the app may be missing. If no app has a login proxy, set `proxyContainers`
  to `[]`: the container is then not needed.
- **Only lines of containers under `labels`.** Some collectors store the events of Kubernetes with the namespace of the app
  and with none of these three labels. The answer then says that a container is not known, although the keys are right. Add
  a label to `labels` that only the lines of containers have.
- **An MCP server in the portal**, such as `@backstage/plugin-mcp-actions-backend`.
- **The Kubernetes plugin of the portal**, with credentials that the server holds. It is optional: without it the state
  of the app is unknown.
- **The catalog.** An app is a `System` with an owner, and each piece of it is a `Component` with `spec.system` set to it.
  With `appLogs.app.entityKind: Component`, an app is a `Component` with an owner, and its only piece is itself. The
  pieces have the Kubernetes annotations. Every entity comes from the app's own address: a `Component` from another one is
  not taken for a piece, and the answer and the portal's log say how many were left out. The name of the `Component`
  is the value of `appLogs.app.pieceLabel` in Loki. Pieces run as Kubernetes Deployments.

## Configure

The required keys:

```yaml
appLogs:
  loki:
    baseUrl: http://loki.example.internal:3100
  app:
    location: https://gitlab.example.com/example-org/apps/{app}/-/blob/main/
    labels:
      namespace: '{app}'

backend:
  actions:
    pluginSources:
      - app-logs
```

**Add `app-logs` to the `pluginSources` list that the portal already has.** The key replaces that list: the block above,
copied as it is, removes the other tools.

An example with the optional keys:

```yaml
appLogs:
  loki:
    baseUrl: http://loki.example.internal:3100
    headers:
      X-Scope-OrgID: example
    timeoutSeconds: 20 # the longest wait for one query
    maxResponseBytes: 4194304 # a larger answer is asked for again with fewer lines
  app:
    entityKind: Component # when each app is one Component, and not a System
    entityNamespace: default # the catalog namespace of the apps
    location: https://gitlab.example.com/example-org/apps/{app}/-/blob/main/
    labels:
      namespace: '{app}'
    kubernetesNamespace: '{app}' # without it, the state is unknown
    kubernetesCluster: production # when the Kubernetes plugin reads more than one cluster
    pieceLabel: app
    containerLabel: container
    podLabel: pod
    container: web # when the first container is not the app itself
    proxyContainers: [oauth2-proxy]
    signInPath: /oauth2/
    versionIsCommit: true # when an image tag is the commit it was built from
  readAll: true # who holds app-logs.read.all reads every app
  retentionHours: 336 # the same value as retention_period in Loki
  timeZone: Europe/Lisbon
  schedule: # only when the apps are switched off by the clock
    days: [mon, tue, wed, thu, fri, sat]
    from: '06:30'
    to: '22:30'
  supportContact: the operations group # who the person calls, by default whoever runs this portal
  slowRequestSeconds: 3 # a request that takes this long counts as slow
  healthPaths: ['/status', '/oauth2/(?:ready|ping)']
  startFailures: ['APPLICATION FAILED TO START']
  failures: ['^E[0-9]{4} '] # errors in a format that the plugin does not know
  ownCode: [com.example.shop, /srv/shop/]
  redact:
    - name: document
      pattern: '[0-9]{3}-[0-9]{4}'
  secretNames: [contraseña, clave]
  messageWords: [es, requerida]
```

[`config.d.ts`](plugins/app-logs-backend/config.d.ts) describes every key. `healthPaths`, `healthChecks`, `noise`,
`startFailures` and `proxyContainers` replace their defaults.

`healthPaths`, `healthChecks`, `startFailures` and `failures` go to Loki, so they must be expressions that RE2 takes: the
plugin refuses a lookahead or a back reference at the start. `noise` and `redact` run in the portal over each line. Keep
them free of nested repetitions such as `(a+)+`, which a hostile line can make very slow.

`noise`, `startFailures` and `failures` run over the message of a line, and a message of the app may quote what a visitor
sent. Write whole phrases of the app, and not one word: whoever types a word of `noise` hides a real failure, and whoever
types a word of the other two makes one up. `startFailures` skips the lines that the app wrote as information or as a
warning.

By default, `healthChecks` knows the lines of pino-http and oauth2-proxy, as they write them. For another server, or when
the collector changes the address at the start of the line, write the line that Loki has. Without one, the answer cannot
tell whether logs are missing. Begin with `^` and what the server writes first: a line that matches is not read, and a
message of the app may quote the rest. This one is for nginx:

```yaml
appLogs:
  healthChecks: ['^[0-9a-f.:]+ - [^"]*"GET /healthz HTTP/[0-9.]+" 2[0-9][0-9] ']
```

With a missing value, or one that it does not accept, the plugin registers no action, writes the reason in the portal's
log, and the portal keeps running. A value of another type than the one in `config.d.ts`, such as a word in
`cacheSeconds`, stops the whole portal: its own configuration check refuses to start.

### Check that it works

1. The portal's log has no line that says `The get-app-logs action is not registered`, nor, after the first call, one that
   says `Loki returned lines without the label`.
2. The portal's MCP server lists the tool `app-logs.get-app-logs`.
3. The owner of an app that runs calls it with the name of that app. `logsRead` is true, and `nextStep` does not say that
   no line was read. When `kubernetesNamespace` is set, `pieces` names each piece, with its state, for up to 10 pieces.
4. Another person calls it with the same name and is refused.

## What it reads, and what it misses

The plugin answers for these formats:

| Format                                             | What the plugin takes from it                                   |
| -------------------------------------------------- | --------------------------------------------------------------- |
| Node with pino and pino-http                       | Level, message, error, stack, request and trace id              |
| Uncaught errors of Node                            | The error, its stack and its cause                              |
| Spring Boot, in Elastic Common Schema JSON or text | Level, message, error and stack; request and trace id from JSON |
| Caddy, in JSON                                     | Requests, and why the piece behind did not answer               |
| oauth2-proxy                                       | Requests, sign-ins, and how many visitors had none              |

Everything else is read as plain lines, such as the output of nginx, Python and Go. The plugin looks there for a level near
the start of the line, the name of an exception, and the common access format. From these lines the answer may say less.
A plain line of 64,000 characters or more never counts as a failure, because its end was cut. The answer then says that a
failure may be missing, and sets `problemsIncomplete`. An error in a format that nothing here describes, such as klog or
the console of .NET, does not count until `failures` names it, and the answer may then say that it shows no failure. Behind
another proxy, such as Envoy, Traefik or HAProxy, a failure of the proxy counts as an error of the app.

A line in the common access format is one of a web server when it starts with the address of the caller, or with the name of
the site and then that address. With the name of a host in the place of the address, it is one only when the user has no
space. Any other line that holds a request, such as `"GET / HTTP/1.1"`, may quote a visitor. It counts as a failure by what
stands before the request, and only when it starts with a date, a time, a level or the name of an error.

These limits are part of the design:

- **One environment.** `labels` and `kubernetesNamespace` name one place for each app.
- **One address for every app.** `location` holds one, so apps spread over several groups are not covered yet.
- **A namespace of its own for the state.** `kubernetesNamespace` must hold `{app}`, because in a namespace that several apps
  share nothing says whose a workload is. The logs of a shared namespace can be read, when another label in `labels` holds
  `{app}`.
- **One cluster.** The state is unknown when several clusters may run the app and `kubernetesCluster` is not set, or when no
  cluster has the name that it gives. The answer and the portal's log name the key.
- **One schedule for every app**, that starts and ends on the same day.
- **The state of 10 pieces.** When an app has more, the answer says so, and `stateNow` is `unknown` unless one of the 10
  fails. The logs are the ones of every piece.
- **An app that was never published** has the state `unknown`, like one whose state could not be read.
- **The name is the app.** Logs belong to a name. If you delete an app and give its name to another one, the new owner reads
  the lines of the old app until Loki's retention removes them. Wait for that long before you use a name again.
- **The name is a Kubernetes name**: lowercase letters, digits and hyphens. An app with any other name is refused.
- **Git hosts.** The address of a catalog file is compared by its path, as in GitLab and GitHub. Where the branch is in the
  query, as in Bitbucket Server, put the query in `location`, for example `.../repos/{app}/browse?at=main`. An address
  with any other query is refused.
- **Lines that only their time ties together.** An error with no trace id, whose line names no request and holds no
  status, may get the route of a request that failed in the same 300 ms, although it belongs to one that was refused.
  When a person leaves within about 30 ms of another request that ends with a 502, the login proxy does not say which of the
  two was left, and the failure may be the one that is not shown.
- **One trace id for many requests.** A browser may give it. Two requests that fail within 3 seconds, in the logs of two
  pieces, then count as one, with the route of the first. An error gets the route of the request of its trace that ends
  next to it, up to 3 seconds away, even when its own ends later. One request whose lines come more than 3 seconds apart
  counts as two. An error that holds the status of another service, such as a 404, is taken for a refusal when every
  request read in its trace is the same one and ended with that status.
- **An error far from the end of its request.** An error that names its request and holds the status of another service can
  be taken for an identical refusal next to it, when its own request fails more than 3 seconds later, or is answered more
  than 30 ms away.
- **A message with a line that starts like a new entry.** When a line of an error's message starts with a level or a date,
  the plugin takes it for another entry, and one failure may count as two.
- **An app that starts its lines as a web server does.** After an address and a dash, the words up to the time are taken for
  the name of a user. An error that is written so, and quotes a request, is not shown.
- **An access line inside the line of a logger.** One that comes after a date or a level is a plain line: its request is not
  counted, a 500 in it is not a failure, and the name in it is not masked. The server of Flask, which writes
  `INFO:werkzeug:` first, is read.
- **A start that failed is known by its words.** An error with the words of `startFailures`, whose line names no request
  and has no trace id of one, is a `did_not_start`, also when the app runs.
- **Many lines in one millisecond.** When one page cannot show all of them, the next page skips the rest.
- **English.** Without `secretNames` and `messageWords`, only English names of credentials are known. A name with an ending
  in another language needs its own entry in `secretNames`.

## Before you turn it on

- **Keep the names of the platform out of reach.** When `labels` and `kubernetesNamespace` are the bare name of the app, an
  app called `kube-system` reads the namespace `kube-system`. Whoever may create a repository in the address of
  `location` picks that name, and the plugin does not check it. Reserve the names of your own namespaces there, or put
  something before or after the name, such as `namespace: 'app-{app}'`.
- **Protect Loki.** The plugin sends at most `loki.maxConcurrentQueries` queries at a time, always for one app, and
  reuses an answer for `cacheSeconds`. Set query limits in Loki too, because other clients query it.
- **Drop Loki's own query log**, or keep it from people who may not read it. Loki writes the text of each query in its
  log, and the text that a person looks for can be personal data.
- **Close Loki to the apps.** The plugin checks the person. It cannot check a program that reaches Loki directly, nor one
  that writes lines there with the labels of another app.
- **Refuse encoded line breaks in the gateway or firewall in front of oauth2-proxy.** oauth2-proxy writes two parameters
  into its log as they came, line breaks included: `error` on its callback, and `rd` on any address. A stranger can write
  whole lines that way. The plugin takes the lines that follow in the same write as text of a visitor, and none of them
  becomes a failure, a sign-in or a request. A real line that falls in those milliseconds is lost with them. When one of
  the lines may be a failure, the answer says so and sets `problemsIncomplete`. Two readings can still take such a line for
  a real one: a search, which gets only the lines with its text and not the one that gives them away, and the reading of
  an app with too many lines, when the stranger sent thousands of line breaks. To keep this rare, refuse `%0A` and `%0D`
  in the query of every address, not only of the callback, and refuse each `POST` under `signInPath` that your sign-in
  does not use. This does not end it: a form that a stranger posts to another address can still carry `rd`.
- **Know what leaves the portal.** The answer goes to the model that the person uses. Credentials, e-mail addresses and
  the patterns of `redact` are masked. The lines of oauth2-proxy and of web servers say that somebody signed in, and not
  who. These are not masked:
  - a name in a sentence, or in a field of JSON such as `user_id`
  - a password that nothing around it announces, such as `curl -u user:password`
  - what follows the first space in a value without quotes, such as `password=two words`
  - a value without quotes after `:` that starts with a common word of a message, such as `password: not so secret`
  - an e-mail address with an accent before the @, in whole or in part
  - an IP address in a plain line, or in a field of JSON with another name than the usual ones, such as `cf-connecting-ip`
    and `forwarded`
  - a private key that the app prints line by line, when each line has a prefix, when the lines are more than two seconds
    apart, or when a search finds only its middle

## Develop

See [AGENTS.md](AGENTS.md) for the commands and [DECISIONS.md](DECISIONS.md) for the reasons.
