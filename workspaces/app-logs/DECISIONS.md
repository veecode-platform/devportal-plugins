# Workspace decisions

## PDR-001: One action that takes the name of the app

**Status:** Accepted

**Context:** The person says "I saved an order and it failed". A tool that asks for a namespace, a label or a query
makes the model guess them. Two tools, one for the state and one for the logs, would nearly always be called together,
and an empty log misleads without the state.

**Decision:** `get-app-logs` needs only `app`. The other parameters are for a time or a text that the person names. The
server builds the query; no input reaches it except the text to look for, escaped.

**Consequences:** A question that this answer does not cover needs the platform's own log viewer.

## PDR-002: The owner reads their app, and a permission reads every app

**Status:** Accepted

**Context:** The people who help an owner need the same logs. Loki often has no access control of its own, so this check
is the only barrier on this path.

**Decision:** The caller must be a signed-in user who owns the entity of the app, or hold `app-logs.read.all`. The check
runs before any request to Loki or Kubernetes. The entity must come from the location that the configuration gives for its
name. Both addresses are parsed before they are compared. An encoded dot or slash is refused, and so is a tab or a line
break, which the parser drops. The plugin registers no action with a location that is the same address for two names. A
refusal names the apps that the person owns, because a wrong name is more common than a wrong person.

An app is of one kind, `System` or `Component`, which `entityKind` sets. The owner, the location and the list of the
person's own apps are read from that kind alone. A name that could mean two entities would leave the choice to the model.

The owner needs no permission, because a permission in the place of ownership would open every app to everyone under a
policy that allows everything, which many portals start with. For the same reason `app-logs.read.all` works only with
`readAll: true`: the plugin cannot see such a policy from its decision.

**Consequences:** A portal that does not set `readAll`, or runs without its permission framework, has owners only. The
origin of an entity is as good as the provider that writes it, and the README names the safe ones.

## PDR-003: What looks like a failure is not always one

**Status:** Accepted

**Context:** In a healthy app, the lines that a search for errors finds are requests that the browser cancelled, visitors
without a session and telemetry agents. A person who cannot read logs has no way to doubt a failure that did not happen.

**Decision:** Each failure has a kind, and only `app_error` and `did_not_start` lead the next step to the code. Known noise,
health checks that passed and visitors without sign-in are counted and left out. `everything` brings them back, so the
owner can check what was left out.

The lines of one failure count once. The trace id joins them, but a browser may give one trace id to many requests. So the
lines of two pieces are one request only when they come within 3 seconds and both failed, or both were refused. An error
goes to the request of its trace that ends next to it, up to 3 seconds away, and to none when two different ones do. With
none so near, it goes to the only request of its trace, if that one ends later: one that had ended says nothing of the
error. When the trace holds others, a request that did not fail counts only within 300 ms.

Without a trace id, an error is tied to a failed request only when both stand within 300 ms and another pairing would give
the same answer. That never happens to an error whose line names another method or path, nor to a request that already has
an error of its own. Otherwise the error stands alone, because a wrong route sends the person to the wrong code. Its route
is then the one that its own line names, with no status, or none. The same holds for an error that is logged early in a
slow request: the duration of the request does not tie them, because it gives the error to the wrong one when two things
fail at once.

An error may hold the status that another service answered. Status and time together prove nothing: a visitor who asks for
a page that does not exist would turn a real failure into a `refused_request`, which the person is told to ignore. The error
is a refusal only when its line names the very request that ended so, or when its trace id holds no other request. A line
names a method and a path, and other people call the same ones. When one of those calls failed within 3 seconds, the error
may be the one of that failure, so it is no refusal. A call that ended in any other way is doubt only within 30 ms: people
often repeat what was refused, and their next try says nothing of the first. Every other error is an `app_error`. When a
refusal with its status stands as near as the failed request, it is tied to neither. An error line with no message, no error
and no other fact is no problem.

The level that the writer gave decides whether a line of text is an error, unless a stack follows the line. A word in the
line, such as the name of an exception, decides only when there is no level. A line of information or a warning never
says that the app did not start, because a framework warns about the address that a visitor typed. In a line that belongs to
a request the same words are an `app_error`, because an app that answers has started.

The rules about words run over what the writer says: the message, the error and the logger. They never run over the
request, which a visitor shapes, nor over the frames of a stack, which name every library on the way. A request inside a
message is left out too. In a line that holds one as web servers write it, the words count only up to the request or an
address, and only when the line starts as a logger starts it: with a date, a time, a level or the name of an error. A server
starts with who called, and a person types the name that follows. A plain line that was cut is not judged either, since it
no longer shows whether it held one, and the answer says that a failure may be missing. A request is judged by its status
alone, except when the app answered it and holds an error in the same line, because an app may fail after its answer began.
A line about a person who left explains one request, and only of the proxy that wrote it. When the person waited 10 seconds
or more before leaving, the request counts as `unreachable`. A health check that fails with 500 or more counts so only when
a proxy wrote it. When the app wrote it, the app was there to answer, and the problem is `unhealthy`.

oauth2-proxy 7.15.6 writes why a request ended with a 502 before the request itself, so the reason belongs to the next
one. It writes the reason to stderr and the request to stdout, and the container runtime gives each its own time: in 2,000
pairs that a container wrote, 69 had the reason in a later millisecond, 4 of them by more than 5 ms and none by more than 26.
So the pairs that stand next to each other come first, with the request up to 5 ms before its reason. A reason that is left
over then belongs to a request that is left over, up to 30 ms before it.

A 502 is `unreachable` only when the proxy says that it did not reach
the piece, because a piece may answer 502 itself. When only a proxy wrote about a failure, the problem names no piece:
the line of the proxy does not say which one is behind it.

**Consequences:** A new kind of noise shows as a failure until the platform adds it to `noise`.

## PDR-004: A silence has a reason, or says that it has none

**Status:** Accepted

**Context:** No line can mean that nobody used the app, that it was off, that it wrote nothing, or that its logs were
lost.

**Decision:** The health checks give each container a rhythm. No other line does, because the use of the app rises and
falls. Where the rhythm stops, the answer has a silence, of the whole app or of one piece: explained by the schedule,
before the first publication, a gap in the collection when a pod of each silent piece ran through it, or unknown. A gap in
the collection does not say whether the lines were lost or never written. The next step forbids both wrong conclusions:
that there was no error, and that the app was down.

The schedule is stated as a fact, "this period is outside its hours", and never as the cause. The answer does not say that
nobody used the app, because the lines cannot prove it: an app may write no requests, a gap may be shorter than a silence,
and there may be a piece that nobody can judge.

**Consequences:** A piece that writes no regular line has no silences, and the answer says for which piece it cannot tell.
A silence under 20 minutes is not reported. A piece that still writes some health checks, or another line that was read,
is not silent.

## PDR-005: Text of a log is data

**Status:** Accepted

**Context:** Anyone on the internet can write into a log, through a path or a browser name, and the text reaches a model.
A login proxy that writes a parameter as it came lets a stranger write whole lines.

**Decision:** Such text goes only in fields whose names start with `untrusted`. `nextStep` is built from fixed sentences.
A secret found in a request does not start a warning, because a visitor can type one. A line is parsed first and masked
field by field afterwards, so that no value can make it unreadable. Every expression of the plugin that runs over a line
takes linear time, because a line can be hostile. So no part that repeats, such as an address in a list, may match one text
in two ways. A long reading pauses so that the portal answers other people: with 3,000 hostile lines, the most that one
reading takes, the longest wait measured was under 100 ms.

A message of the app may quote what a visitor sent, and nothing in the line says so. A visitor who knows the words can
then make the answer show a failure that did not happen, hide one behind the words of `noise`, or warn about a secret that
they typed. The defaults are texts that nobody types by chance, which makes this rare and does not end it.

In a field whose name marks a secret, only a sentence of known words is shown, such as "must have 8 characters", because
validation messages use the name of the field that they refuse. One word or a number is masked, since it may be the
password itself, and it starts no warning, since it may be a message. Where a value has no quotes, nothing says where it
ends: it is masked up to the next space. The rest of the line stays, because it often says what went wrong, as in
`could not read secret: ENOENT: no such file`, and a password with spaces shows from its second word on. The patterns of `redact` run over numbers too.

The audit event says who read which app and whether as its owner. It carries no period, no text and no reason of a
refusal, because many portals write it in a log that more people read.

A health check that passed is not read at all, so its expression begins with how the server starts the line. By its end
alone, a coupon code typed as that end would hide the error that quotes it. In a line of pino-http, only the request of the
line itself counts: one inside a text or another field, such as a body that the app logs, may be a visitor's. The access
line of a web server is known by its start too, for the same reason: an address, or the name of a host that is no level and
no date.

In a container of `proxyContainers`, a line in no format of oauth2-proxy is a visitor's text. No rule judges it, and it
never joins a line of the proxy. After a line in which oauth2-proxy writes a parameter as it came, the lines of the same
5 ms are a visitor's too, whatever their format is. A real line among them is lost, so the answer says when one of them
may be a failure. The search for older problems asks for that first line too, because without it the others look real.

This protection depends on the label of the container. A line without that label is judged only in a format of the login
proxy or of the error log of nginx, and the answer says that errors of the app may be missing. To take it for the app would
let a stranger write failures, and a wrong name in the configuration would open that door in silence.

Who signed in is not shown, also with `everything`. oauth2-proxy writes the user of the identity provider when it has no
e-mail address, and nothing marks that text as the name of a person. That name and the request id before it may both hold
spaces and dashes, so where one ends is not always known. It does not matter: everything between the address and the time is
left out, and only a dash alone at its end says that nobody signed in.

**Consequences:** The names of pieces and containers are returned only when they are valid values of a Kubernetes label. A
stranger can make the answer say that a failure may be missing. The README says what to refuse before it reaches the
login proxy.

## PDR-006: What differs from one company to another is configuration

**Status:** Accepted

**Context:** Who helps an owner, what an image tag means, which paths are health checks and in which language a password is
announced differ between companies. So does the kind of entity that stands for an app in the catalog. A sentence that is
wrong in one of them sends the person to the wrong place.

**Decision:** The code holds English and the defaults of public tools. `entityKind`, `supportContact`, `versionIsCommit`,
`schedule`, `retentionHours`, `healthPaths`, `signInPath`, `failures`, `secretNames` and `messageWords` hold the rest.
Without a schedule or a retention, the answer does not mention one. A key that is missing, or a label that Loki does not
have, is named in the portal's log.

`nextStep` states what the plugin read and offers what may come next. It gives no likely cause, because that differs from one
app to another. The person may ask `supportContact`; the answer says to tell them only for what the platform alone can
change, such as a key of `appLogs`. The assistant offers a change, and makes and publishes it only when the person asks.

**Consequences:** A platform that does not set them gets answers that are correct and less precise.
