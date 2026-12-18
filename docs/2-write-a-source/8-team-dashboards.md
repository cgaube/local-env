# Team dashboards

Once your computers send local-env's commands to your own OpenTelemetry backend
([Onboard your team](6-onboard-your-team.md#see-how-your-team-uses-local-env)),
these dashboards show how your team uses it: the commands that run, the ones
that fail, how long they take, and the errors grouped as issues.

Each failed command has a `local_env.error.id`: the same failure has the same id
on every computer, whatever names or numbers its message holds. The **Issues**
panels group by it.

## Grafana

For Grafana with Tempo (Grafana Cloud, or your own):

1. Download
   [`local-env-grafana.json`](https://github.com/cgaube/local-env/blob/main/docs/public/dashboards/local-env-grafana.json).
2. In Grafana, open **Dashboards** → **New** → **Import**, and upload the file.
3. Pick the Tempo data source that receives your spans, then **Import**.

| Panel                                  | Shows                                                           |
| -------------------------------------- | --------------------------------------------------------------- |
| Command runs, Failed runs, Slowest p95 | Three numbers for the time range                                |
| Runs per command, Failures per command | Bars over time, one color for each command                      |
| p95 duration per command               | How slow each command is, over time                             |
| Runs per version                       | The versions of local-env in use                                |
| Issues                                 | Failures by error id: command, latest message, count, last seen |
| Recent failures                        | Each failed run, with its error. Click one to open its trace    |

The panels query Tempo with TraceQL. **Issues** groups the newest 500 failed
runs of the time range.

## Other backends

Any backend that takes OTLP works: PostHog, Datadog, Honeycomb, OpenObserve, and
more. The attributes to chart are the same everywhere:

| Attribute                        | What it is                             |
| -------------------------------- | -------------------------------------- |
| `local_env.command`              | The command (`sources add`)            |
| `local_env.outcome`              | `success`, `failure` or `cancelled`    |
| `process.exit.code`              | The exit code                          |
| `local_env.error.id`             | The issue of a failure                 |
| `local_env.doctor.failed`        | The checks that `doctor` found failing |
| `exception.message` (span event) | The error message                      |
| `service.version`                | The version of local-env (resource)    |
| `service.instance.id`            | The install id (resource)              |

[Telemetry](https://github.com/cgaube/local-env/blob/main/architecture/telemetry.md#the-format)
lists them all.
