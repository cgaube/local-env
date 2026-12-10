# Telemetry

## What it does

local-env writes what it does to a log on the Mac, in the
[OpenTelemetry](https://opentelemetry.io) format. It sends this log to one
destination: the maintainer of local-env, or the company of the user. The
maintainer sees which commands people use, how long they take, and what fails.

### What is recorded

| Signal            | When                                           | What it holds                                                                                           |
| ----------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| A command run     | A command ends                                 | The command (`sources add`), the outcome, exit code, duration                                           |
| Its error         | A command fails                                | The type and the message of the error, and an error id                                                  |
| What doctor found | `doctor` finds problems                        | The groups of the checks that failed (`DNS`, `Registries`). Not an error                                |
| A skill change    | local-env installs, updates or removes a skill | The action, the outcome, the error code, the skill, its repository and its source. For the company only |

Each signal also has the local-env version, the environment, the Darwin version,
the architecture and the install id. A command run also says if the dashboard
agent ran it.

local-env never records the arguments of a command, a secret, or what you type.
Error messages lose the home folder, the user name, email addresses and the
tokens of URLs. The maintainer's copy also loses the paths and the names of your
company's things (see below).

A skill change is a log record (`skill`). Its lines are never shared, so the
maintainer gets none of them: only the count of `skills update` runs. The
[skills](skills.md) library has its own telemetry, which local-env always turns
off.

The dashboard records nothing of its own yet. The actions of the dashboard run
as commands (`install`, `update`, `deploy`), so local-env records them like the
others.

### Where it goes

| Situation                                  | The maintainer gets      | The company gets                             |
| ------------------------------------------ | ------------------------ | -------------------------------------------- |
| No endpoint, telemetry on (the default)    | Each command, anonymized | No endpoint: nothing                         |
| No endpoint, the user turns telemetry off  | Nothing                  | No endpoint: nothing                         |
| The company sets an OpenTelemetry endpoint | Nothing                  | Each command, complete, whatever the setting |
| `OTEL_SDK_DISABLED=true`                   | Nothing                  | Nothing                                      |

- **Anonymized** means that the error messages lose the names of the sources and
  logins, the paths, the hosts, the domain, the queries of URLs, the IP
  addresses and the AWS account ids and ARNs. They show `<source>`, `<login>`,
  `<path>`, `<host>` in their place.
- **Complete** means that the company gets the messages as they are written,
  with the names (only the home folder, the user name, email addresses and the
  tokens of URLs are out). The telemetry setting of the user does not stop it:
  the setting is only about the maintainer.
- The log on the Mac is written in all situations:
  `~/.local-env/volumes/telemetry/otlp/<date>.jsonl`. It keeps 14 days.

The maintainer's destination is a PostHog project. local-env sends to it over
OTLP, the same way that it sends to a company. The project discards the IP
addresses of what it receives. Its
[public dashboard](https://us.posthog.com/shared/ZghVbqyy0krNxOnT7Lo7QBU90bkiYA)
shows what it gets, live: the commands, durations, failures and versions of the
releases.

### How to turn it off

| To stop                     | Do this                                                                |
| --------------------------- | ---------------------------------------------------------------------- |
| What goes to the maintainer | `local-env config set telemetry false`                                 |
| The same, for a whole Mac   | `LOCAL_ENV_DISABLE_TELEMETRY=1` or `DO_NOT_TRACK=1` in the environment |
| Everything                  | `OTEL_SDK_DISABLED=true` in the environment                            |

- `local-env setup` asks for the setting (`telemetry` in `config.json`). It is
  on by default.
- `local-env onboard`, which a company's onboarding script runs, turns it off on
  a new Mac. A Mac that was set up before keeps its setting.
- The first command that sends something says so once, in an `info` callout.
- `local-env doctor` and `local-env config set telemetry` show where the
  telemetry goes, and why. The dashboard has no switch for it.
- When `CI` is set (GitHub Actions sets `CI=true`), nothing goes to the
  maintainer.

A checkout of the repo (`bun run local-env`, or `./local-env` built by
`bun install`) records as `development`. A release records as `production`. The
tests send nothing to the maintainer.

### For a company

A company gets each command of its Macs in its own tools: an OpenTelemetry
Collector, Datadog, Honeycomb, Grafana, and more. It uses the standard variables
of OpenTelemetry, which every instrumented tool reads. There is nothing specific
to local-env to build.

#### Set the variables

Set these variables in the shell of each Mac, with a device management tool or
with the onboarding script:

```sh
export OTEL_EXPORTER_OTLP_ENDPOINT=https://otel.example.com
export OTEL_EXPORTER_OTLP_HEADERS=api-key=xxxx
# Optional: what to add to each span (who, which team)
export OTEL_RESOURCE_ATTRIBUTES="team=platform,user.name=$USER"
```

Then each command sends its span there, in the background. This includes the
commands that fail or that the user cancels.

| Variable                                                          | What local-env does with it                                                                                  |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `OTEL_EXPORTER_OTLP_ENDPOINT`                                     | The base URL. Spans go to `<OTEL_EXPORTER_OTLP_ENDPOINT>/v1/traces`                                          |
| `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`                              | Rarely necessary: the full URL for spans, when the backend does not take them at `<base>/v1/traces`          |
| `OTEL_EXPORTER_OTLP_HEADERS`, `OTEL_EXPORTER_OTLP_TRACES_HEADERS` | `key=value,…`: the authentication of the backend. The `TRACES` headers win, and go with the spans only       |
| `OTEL_RESOURCE_ATTRIBUTES`                                        | `key=value,…`: added to the resource of each span                                                            |
| `OTEL_EXPORTER_OTLP_PROTOCOL`                                     | local-env sends OTLP over HTTP with JSON. With `grpc`, it sends nothing, to the company or to the maintainer |
| `OTEL_SDK_DISABLED=true`                                          | local-env sends nothing. It still writes the log                                                             |

OpenTelemetry Collectors (port 4318), Datadog, Honeycomb, Grafana Cloud and most
vendors accept OTLP over HTTP with JSON.

#### Give local-env its own endpoint

The standard variables apply to all the tools of the Mac. A company can want
local-env in another place. A developer can set `OTEL_EXPORTER_OTLP_ENDPOINT` in
their shell for their own app. For these cases, give local-env its own endpoint:

| Variable                                | What local-env does with it                                                                              |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `LOCAL_ENV_OTEL_EXPORTER_OTLP_ENDPOINT` | The base URL for local-env only. It wins over the standard variables, `OTEL_SDK_DISABLED` and `grpc` too |
| `LOCAL_ENV_OTEL_EXPORTER_OTLP_HEADERS`  | Its authentication. local-env never sends `OTEL_EXPORTER_OTLP_HEADERS` to this endpoint                  |

`OTEL_RESOURCE_ATTRIBUTES` applies to both endpoints.

#### Or collect the log

A company that already runs a collector on its Macs can read the log instead.
For example, with the OpenTelemetry Collector:

```yaml
extensions:
  # Remembers where it stopped, across restarts
  file_storage:
    directory: /var/lib/otelcol/storage
    create_directory: true
receivers:
  otlp_json_file:
    include: [/Users/*/.local-env/volumes/telemetry/otlp/*.jsonl]
    start_at: beginning
    storage: file_storage
processors:
  attributes:
    actions:
      - key: user.name
        value: '${env:USER}'
        action: insert
exporters:
  otlphttp:
    endpoint: https://otel.example.com
service:
  extensions: [file_storage]
  pipelines:
    traces:
      receivers: [otlp_json_file]
      processors: [attributes]
      exporters: [otlphttp]
```

In both cases, the company adds who the user is, if it wants. local-env never
does. [Team dashboards](../2-write-a-source/8-team-dashboards.md) gives a
ready-made Grafana dashboard.

## How it works

```mermaid
flowchart LR
  cli[local-env command] --> file[volumes/telemetry/otlp/YYYY-MM-DD.jsonl<br/>every attribute]
  file --> maintainer[OTLP sender, anonymized<br/>shared lines only]
  maintainer --> ph[Maintainer's PostHog<br/>/i/v1/traces]
  file -.-> company[OTLP sender, complete<br/>when an endpoint is set,<br/>in place of the maintainer's]
  company -.-> vendor[Company's collector, Datadog, Grafana…]
  file -.-> collector[Or the company's own collector<br/>reads the file]
```

```mermaid
sequenceDiagram
  participant cli as local-env <command>
  participant file as otlp/<date>.jsonl
  participant flush as local-env telemetry-flush (detached)
  participant cursors as volumes/telemetry/cursors.json
  participant dest as Destination (OTLP)
  Note over cli: endCommand, once parseAsync() resolves or rejects
  cli->>file: append the span of the command, one line
  cli->>flush: start it, detached, then exit at once
  flush->>flush: take flush.lock, or stop
  flush->>cursors: read the cursor of the destination
  flush->>file: read the complete lines after it
  flush->>dest: send the records, OTLP JSON
  flush->>cursors: move the cursor past what the destination took
```

### The code

| File (`apps/cli/src/`)                 | What it does                                                               |
| -------------------------------------- | -------------------------------------------------------------------------- |
| `main.ts`                              | Records each command when it ends                                          |
| `telemetry/telemetry.ts`               | Writes the log, decides what may go to the maintainer, runs the flush      |
| `telemetry/otlp.ts`                    | Builds and reads the OTLP JSON lines, by hand (no OpenTelemetry SDK)       |
| `telemetry/anonymize.ts`               | Takes the company's names out of the maintainer's copy, makes the error id |
| `telemetry/destinations/index.ts`      | Lists the destinations: the maintainer's, and the company's                |
| `telemetry/destinations/otlp.ts`       | Sends to an OTLP/HTTP endpoint, reads the `OTEL_*` variables               |
| `commands/telemetry-flush.ts`          | The hidden command that sends, in the background                           |
| `core/settings/telemetry.ts`           | The setting: the `setup` question and `config set telemetry`               |
| `commands/doctor.ts`                   | Says where the telemetry goes, and notes what doctor found                 |
| `utils/exit.ts`, `utils/last-error.ts` | How a command ends, the last error it printed, what doctor found           |

### The rules

- **Every command ends in one place.** Commands never call `process.exit()`.
  They throw with `exit()` or `fail()`. `main.ts` records the command in
  `endCommand`, once `parseAsync()` resolves (success) or rejects (failure,
  cancel).
- **"Shared" is decided when a line is written.** Each line says if the
  maintainer may get it (`local_env.telemetry.shared`): the setting is on and no
  variable blocks it, when the command starts and when it ends. A company
  endpoint is one of these blocks (`company-endpoint`).
- **One cursor for each destination**, in `volumes/telemetry/cursors.json`. A
  destination reads the lines after its cursor and moves the cursor past what
  the backend accepted. A backend that is down keeps its cursor, and the next
  command sends again. The retryable answers of the OTLP spec (`429`, `502`,
  `503`, `504`) and network errors keep the batch. Any other error drops it, as
  the OpenTelemetry SDKs do.
- **One flush at a time** (`volumes/telemetry/flush.lock`, with
  [proper-lockfile](https://github.com/moxystudio/node-proper-lockfile): a lock
  that is not refreshed for 10 seconds belongs to a flush that was killed). A
  flush that finds the lock taken stops. The flush that holds it does another
  round if commands wrote lines meanwhile.
- **Turned off, the waiting lines are skipped.** `skipPendingSignals()` moves
  the cursor of the maintainer to the end of the log.
- **`reset` keeps `volumes/telemetry/`**: the log, the cursors and the install
  id (`volumes/telemetry/id`, a random UUID). It removes `config.json`, so it
  leaves `volumes/telemetry/opted-out` when telemetry was off: the default stays
  off. It also removes `notice-shown`, so the notice comes again when telemetry
  is on.

The two destinations (`destinations/index.ts`):

| Id          | Where                                                  | Gets                                       |
| ----------- | ------------------------------------------------------ | ------------------------------------------ |
| `local-env` | The maintainer's PostHog: `/i/v1/traces`, `/i/v1/logs` | The shared lines only, with `anonymize` on |
| `otlp`      | The company's endpoint, from the variables             | Every line, as written                     |

### Anonymizing and the error id

Before a line is written, `scrub()` removes the home folder, the user name,
email addresses, the password of a URL and the signatures and tokens of a URL
query (`X-Amz-Signature`, `token`, and more) from the error message.

For the maintainer, `anonymize` also drops the `local_env.private.*` attributes
and replaces in the error message:

- the names of the sources, their labels and their logins, of four characters or
  more (shorter names, like `dev` or `ecr`, are words)
- a host of three labels or more (`ghcr.io`, with two, is a public service)
- the configured domain
- 12-digit AWS account ids and AWS ARNs
- paths of the Mac
- the query of a URL
- IPv4 addresses (the port stays)

`local_env.error.id` is a hash of the command, the type of the error and the
shape of the message (anonymized, without paths and numbers). The same failure
has the same id on every Mac, for the maintainer and for the company.

### The format

Each line is one OTLP JSON object (`resourceSpans`, `resourceLogs`), as the
`file` exporter of the OpenTelemetry Collector writes it and its
`otlp_json_file` receiver reads it. Company dashboards depend on these
attributes: a change increases `local_env.schema_version` and goes in the
release notes. local-env reads the lines of older and newer versions: it ignores
the fields it does not know, gives a default to the ones that are missing, and
skips a record that it cannot read, so one bad line never stops the sending.

The resource:

| Attribute                     | Value                                         |
| ----------------------------- | --------------------------------------------- |
| `service.name`                | `local-env`                                   |
| `service.version`             | The version of local-env                      |
| `service.instance.id`         | The install id                                |
| `deployment.environment.name` | `development` (a checkout) or `production`    |
| `os.type`, `os.version`       | `darwin`, the Darwin version (25.x: macOS 26) |
| `host.arch`                   | `arm64` or `amd64`                            |
| `local_env.schema_version`    | The version of these attributes: `1`          |
| `local_env.telemetry.shared`  | The maintainer may get this line              |

The signals:

| Signal            | OTLP                                      | Attributes                                                                                                            |
| ----------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| A command run     | Span `command`, status ok, error or unset | `local_env.source` (`cli`), `local_env.command`, `local_env.outcome`, `process.exit.code`, `local_env.from_dashboard` |
| Its error         | `exception` event of the span             | `exception.type`, `exception.message`. The span also gets `local_env.error.id`                                        |
| What doctor found | Attribute of the span, status ok          | `local_env.doctor.failed`: the groups of the checks that failed (`DNS,Registries`). The exit code stays 1             |

`local_env.private.*` will hold the names of a company's roles, sources and
templates. The log and the company get them, the maintainer never does.

## Why

### One format, one way to send

- **One log, in the OpenTelemetry format.** Each company wants other fields and
  another vendor. Collectors read OTLP files, and vendors accept OTLP. The
  company's own filters do the rest, with no code in local-env.
- **One sender, the maintainer's too.** The maintainer's PostHog accepts OTLP.
  There is one adapter to maintain, and the maintainer sees what a company sees.
  PostHog's Tracing has no ready-made analytics, so the maintainer's dashboard
  is SQL on the spans.
- **Spans for runs.** A run is a tree: a command, its steps, its roles. Spans
  keep this tree, with the time and the status of each part.
- **Written by hand, with `fetch`.** The writer builds a few JSON shapes. An SDK
  makes the binary larger, and its queue cannot be flushed from an exit handler.
- **One cursor for each destination.** A backend that is down holds back only
  its own cursor. Nothing is copied for each vendor.

### Sending without waiting

- **A process of its own.** A command never waits for a backend, even on a slow
  network. Its signal goes when it ends. A signal made offline goes with the
  next command.
- **No timer.** Each command starts a flush, which also sends what failed
  before. Nothing runs between commands, not even in the dashboard agent.
- **One flush at a time.** An OpenTelemetry backend does not drop a span that it
  gets twice.
- **Commander's hooks, and no `process.exit()`.** A failure throws up to the one
  `catch` of `main.ts`. So local-env records a failed or cancelled command like
  the others, with its exit code.
- **Ctrl-C is recorded too.** A command that seems stuck ends with Ctrl-C, not
  with an error: without it, the worst moments leave no trace. A signal
  (`SIGINT`, `SIGTERM`, `SIGHUP`) while a command runs closes the output with
  "Cancelled" and exits with 128 + the signal, which `process.on('exit')`
  records as `cancelled`, with its duration. During a run of Ansible, the run
  folder's own handler cleans up first (`run-folder.ts`).

### The company

- **The standard variables, no policy file.** A company configures local-env
  like any instrumented tool. `doctor` and `config set telemetry` show the
  endpoint, so it is never silent. A source's role could set the variables too,
  but a role can already run as root: to add a source is to trust it.
- **The company gets every line.** The telemetry setting and `DO_NOT_TRACK` are
  about what goes to the maintainer, a stranger. The company's endpoint is the
  company's own, on its own Macs.
- **The company's endpoint replaces the maintainer's.** The first question of a
  company is "does this tool send our data to a third party?". With an endpoint,
  the answer is no. A developer who points the variable at their own collector
  (a local Jaeger) gets the same: every OpenTelemetry tool behaves this way.
- **A `LOCAL_ENV_` endpoint beside the standard one.** The standard variables
  are shared by all the tools of the Mac. local-env's own variable wins, as
  other tools do with theirs. It takes its own headers only, so the credentials
  of the shared endpoint never go to another host.
- **`OTEL_SDK_DISABLED` stops everything.** OpenTelemetry defines it as "no
  telemetry from this process". A company that sets it wants nothing to leave
  its Macs. An endpoint that local-env cannot use (gRPC) also stops the
  maintainer's: the company asked for its own.

### Privacy

- **Anonymized for the maintainer.** An error message tells which source or
  login failed. This is the company's business, and the company's endpoint wants
  it complete. The maintainer needs the shape of the error, not the names.
- **No arguments.** The arguments of a command name sources, paths and
  templates. The command is enough to know what people use.
- **Each line says if it may be sent.** The setting and the variables are known
  when the line is written. A later flush, in another environment, cannot send a
  line that was written while sending was off.
- **Checked when a command starts and when it ends.** `reset` removes
  `config.json`, whose default is on. With a check at the end only, a reset with
  telemetry off would be sent. `config set telemetry false` is off at the end,
  so it is not sent either.
- **Off for a company's onboarding.** A company that onboards its team with
  local-env rarely wants its Macs to report to a stranger. Turned off at the
  first setup, its Macs send nothing to the maintainer until an employee turns
  it on.
- **On by default.** Few people turn on an option. The setup question and the
  callout make it visible, and local-env respects `DO_NOT_TRACK`.
- **Changed in a terminal only.** It is set once, at the setup, and rarely
  again: a switch in the dashboard would bring it back to mind on each visit.
  `local-env config set telemetry` changes it.
- **`LOCAL_ENV_DISABLE_TELEMETRY` beside `DO_NOT_TRACK`.** A company or a CI can
  turn off local-env by name, without the other tools that read `DO_NOT_TRACK`.
- **Nothing to the maintainer from CI.** A CI run is not the use of a person: it
  only adds noise to the numbers. Its log is still written, for the company.

### Errors

- **An error id, not an issue tracker.** No backend makes issues from OTLP.
  PostHog's Error Tracking and Sentry read the events of their own SDKs, and the
  OTLP endpoint of Sentry drops span events. A stable id for each failure is
  what they group by. Any backend can count occurrences, installs, first and
  last seen, and alert on a new id with a query. To resolve and assign issues
  stays in the products of the vendors.
- **What doctor finds is not an error.** A check that fails is a problem of the
  Mac (a registry that refuses a token, DNS not set up), and doctor found it as
  it should. The span names the groups of the checks, with no error and no error
  id, so the issues hold only the errors of local-env. The groups still show
  what goes wrong most often, which can point to a bug in `setup`.

### The log

- **Written even when sending is off.** The setting is about what goes to the
  maintainer. The log stays on the Mac: the dashboard can use it, and to collect
  it is the company's decision.
- **In the home folder.** `LOCAL_ENV_HOME` moves it with the rest, and the tests
  get their own. A company's collector reads a fixed path:
  `~/.local-env/volumes/telemetry/otlp/`.
- **`reset` keeps the telemetry folder.** If not, a reset removes its own
  record, and the next setup is a new install. To remove it, delete the folder.
  `reset` tells where it is.
- **A reset keeps an opt-out.** A person who turned telemetry off does not get
  it back on because they started over. The marker is in the telemetry folder,
  not in `config.json`: with a `config.json`, `onboard` takes the Mac as set up
  and keeps its domain.
- **The environment from local-env.** A configuration file can say anything.
  local-env knows if it runs from a checkout.
- **No dashboard signals yet.** What the dashboard does on the Mac runs as a
  command, with `from_dashboard`, so local-env already records it. Page views
  answer a question that nobody asks yet. Later, the page can send them to the
  agent, which writes log records. The format has room for them.

## Not built yet

- **Steps and roles.** The steps of `install` and `onboard` (`step` spans), each
  role of a playbook (`role` spans: outcome, `become`, the module of the failed
  task) and each stack deploy (`stack_deploy` spans), as child spans of the
  command. The names of roles, sources and templates go in
  `local_env.private.*`.
- **The dashboard reads the log.** The `GET /activity` of the agent groups the
  last runs by trace id. First use: **Needs attention** shows the last failed
  `install`, the role where it stopped, and a button to run it again. Then, a
  card of recent activity on the Overview.
- **Gauges**, as OTLP metrics, written by `start` or `doctor`: the days before
  the certificate expires, the stacks behind their template.
- **`local-env telemetry log`**, a command that shows the log in a form that
  people can read. OTLP JSON is for machines.

## Limits

- A command stopped with `kill -9` records nothing: no process can catch it.
- Anonymizing works from names. A name of fewer than four characters, a host of
  two labels, or a company name that the message spells in another way stays.
- If a backend accepts a batch but answers after the 5-second timeout, the next
  flush sends the batch again.
- The first time a company sets its endpoint, it gets what the log holds: up to
  14 days of commands.
- The variables must be in the environment of the commands: a shell profile, or
  `launchctl setenv` for what starts outside a shell. The dashboard agent gives
  its own environment, from the `local-env start` that started it, to the
  commands that it runs.
- What failed to send waits for the next command. A Mac where nobody runs
  local-env again sends nothing more.
- A destination that is offline for more than 14 days loses what the log
  removed.
