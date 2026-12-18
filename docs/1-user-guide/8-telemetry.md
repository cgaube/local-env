# Telemetry

local-env sends anonymous usage and errors to its maintainer: the commands you
run, how long they take, and what fails, with a random id. It never sends a
name, a path, a secret, or the arguments of a command.

To turn it off, run:

```sh
local-env config set telemetry false
```

`LOCAL_ENV_DISABLE_TELEMETRY=1` or `DO_NOT_TRACK=1` in your shell turns it off
too. Nothing is sent when `CI` is set.

local-env also keeps a log of what it does on your computer, in
`~/.local-env/volumes/telemetry/otlp/`, for 14 days, whether telemetry is on or
off. Your company can get it in its own tools: with OpenTelemetry variables on
your computer (`OTEL_EXPORTER_OTLP_ENDPOINT`), every command goes to its
endpoint, whatever this setting says, and nothing goes to local-env's
maintainer. `local-env doctor` says when it does.

> [!TIP]
> The
> [public dashboard](https://us.posthog.com/shared/ZghVbqyy0krNxOnT7Lo7QBU90bkiYA)
> shows everything the maintainer receives, live.
> [Telemetry](https://github.com/cgaube/local-env/blob/main/architecture/telemetry.md)
> lists every event.
