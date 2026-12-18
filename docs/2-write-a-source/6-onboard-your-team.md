# Onboard your team

A new employee needs Homebrew, local-env, your source and the tools of their
job. One script can do all of it, and your team gets it in one command to paste
in a terminal:

```sh
/bin/bash -c "$(curl -fsSL https://example.com/local-env/onboarding.sh)"
```

The script is
[`onboarding.sh`](https://github.com/cgaube/local-env-templates-example/blob/main/onboarding.sh)
in the template source: a source made from the template has it already (see
[Create a source](1-source-repo.md)).

## Set it up

1. In `onboarding.sh`, set the values at the top:
   - `LOCAL_ENV_SOURCE_URL`: the git repo of your source.
   - `LOCAL_ENV_DOMAIN`: the domain of the local apps, `dev.test` by default.
     The script sets it on the first run only.
   - `LOCAL_ENV_PROFILE`: the profile to install, by name. Empty, the employee
     picks one.

   They are defaults: an environment variable of the same name wins, so a script
   of yours that runs this one can set them
   (`LOCAL_ENV_PROFILE=backend /bin/bash -c "$(curl …)"`, or
   `export LOCAL_ENV_PROFILE=backend`).

2. Serve it where a new computer can download it without a login. A public repo
   can use the raw URL of the file
   (`https://raw.githubusercontent.com/<owner>/<repo>/main/onboarding.sh`). The
   raw URL of a private repo needs a login: copy the file to your intranet or to
   a public page.
3. Give your team the command, with your URL.

To try it with the template source:

```sh
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/cgaube/local-env-templates-example/main/onboarding.sh)"
```

## What the script does

1. It checks the computer: macOS on Apple Silicon, in a terminal.
2. It installs Homebrew when it is missing, and adds it to `~/.zprofile` for the
   next terminals.
3. It checks that Docker runs. A Docker engine that runs is kept. Otherwise, it
   installs Colima (free) with Homebrew's `docker` CLI, Docker Compose and
   Buildx, and starts it as a Homebrew service (`brew services start colima`):
   it starts again at each login, like Docker Desktop. The first start downloads
   the VM of Colima: the script waits up to 5 minutes, and prints a dot every 2
   seconds. It stops at once if Colima stops with an error, and names its log.
   To stop it, run `brew services stop colima`: launchd starts it again after
   `colima stop`. To use another engine (OrbStack, Docker Desktop), install and
   start it before the script, from a script of yours that then runs this one,
   or change `ensure_docker` in your copy.
4. It installs local-env with Homebrew, or upgrades it.
5. It hands over to `local-env onboard <source> --domain <domain>`
   (`--profile <profile>` when you set one), which does the rest in one flow:
   - `local-env setup --yes`: the DNS and the certificate. The domain applies on
     the first run only: a computer set up before keeps its own.
   - `local-env sources add`: your source. Skipped when it is already added.
   - `local-env start`: the core services.
   - The bootstrap of your source, when it has one: the roles that make the
     computer ready for its logins (see [Bootstrap the logins](7-bootstrap.md)).
   - The logins of your source, as `local-env login`: a login that fails is
     said, and the install goes on.
   - `local-env install`: the profile you set, or the one the employee picks. On
     the next runs, it installs the saved profile again. It ends with the AI
     skills and the MCP servers of the profile. An employee who has no AI agent
     yet gets the servers at the next `install` or `update`, once an agent is
     installed (see [MCP servers](../1-user-guide/7-mcp-servers.md)).

   It ends with what it installed and the address of the dashboard.
   `local-env onboard` is not in `local-env --help`: it is for this script, and
   the everyday commands are `start`, `update` and `install`.

The employee types their password for Homebrew, the DNS and the certificate, and
for the tools that need sudo. The Homebrew installer needs an administrator
account: when your employees are standard users, install Homebrew with your
computer management tool first, and the script skips that step. A private source
repo asks for their git login, and the logins of your source (registries, secret
managers) are asked as usual: see [Secrets](5-secrets.md).

Run the script again at any time: each step skips what is already done. When a
step fails (Docker is not started, the git login is wrong), the script says what
to fix, and the next run goes on from there. At the end, the employee opens a
new terminal: the one that ran the script does not find `brew` and `local-env`
when the script installed them.

## See how your team uses local-env

`local-env onboard` turns off what goes to the maintainer of local-env on a new
computer: your team's computers send it nothing. An employee can turn it on
again with `local-env config set telemetry true`.

local-env records each command it runs (which command, how long, how it ended,
and the error when it failed) in OpenTelemetry's format. To get them in your own
observability tool (an OpenTelemetry Collector, Datadog, Honeycomb, Grafana…),
set OpenTelemetry's standard variables on your team's computers, with your
computer management tool or in the shell profile your onboarding sets up:

```sh
export OTEL_EXPORTER_OTLP_ENDPOINT=https://otel.example.com
export OTEL_EXPORTER_OTLP_HEADERS=api-key=xxxx
export OTEL_RESOURCE_ATTRIBUTES="team=platform,user.name=$USER"
```

Every command then sends its span there, whatever the employee's telemetry
setting, which is only about the maintainer of local-env, and nothing goes to
the maintainer. `local-env doctor` shows where it goes. To send nothing at all,
set `OTEL_SDK_DISABLED=true`. To send local-env somewhere else than your other
tools, use `LOCAL_ENV_OTEL_EXPORTER_OTLP_ENDPOINT` and
`LOCAL_ENV_OTEL_EXPORTER_OTLP_HEADERS` instead: they win over the standard
variables.
[Telemetry](https://github.com/cgaube/local-env/blob/main/architecture/telemetry.md#for-a-company)
lists the variables, the attributes, and how to collect the log file instead.
[Team dashboards](8-team-dashboards.md) gives a ready-made Grafana dashboard.

## Why `bash -c "$(curl …)"`, not `curl … | bash`

The command downloads the script, then runs it, like the Homebrew installer.
With `curl … | bash`, bash reads the script from the pipe, and the script's
questions would read their answers from that pipe instead of the keyboard. The
script handles this case too, so both commands work.

If the download stops halfway, the script does nothing: it only starts at its
very last line.
