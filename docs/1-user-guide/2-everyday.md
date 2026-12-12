# Everyday use

## Start and stop

```sh
local-env start     # after a restart of your Mac
local-env stop
local-env status
```

local-env does not start with your Mac: run `local-env start` when you need it.
`start` also renews the certificate when it expires soon, and starts the
dashboard agent, which lets the dashboard install your tools.

## Keep it up to date

```sh
local-env update
```

`update` updates everything, in this order: local-env itself (with Homebrew),
its services, your sources, the stacks deployed from their templates, the images
of your containers, and your [skills](7-skills.md). When a template changed, it
shows the change and asks before it applies it. Your own edits to the stack are
kept. `local-env update --dry-run` only shows what would change.

local-env tells you when a new version is out, at most once a day.

## The dashboard

`https://local-env.dev.test` shows:

- **Overview**: the services of local-env, your sources and what each one holds,
  and your logins.
- **Profiles**: the sets of tools for each job. Pick yours there.
- **Tools**: every tool of your sources. Pick the ones you want, set their
  variables, and install them.
- **Docker**: the templates of your sources, to deploy (see
  [Deploy apps](3-apps.md)), and every route of the proxy, with a link to each
  app.
- **Skills**: the AI agent skills of your sources, to install for every agent on
  your Mac (see [AI skills](7-skills.md)).
- **Settings**: turn telemetry on or off (see below).

Press `⌘K` (or click the terminal button beside the theme switcher) to run
`local-env install` or `local-env update` from any page, or to go to a page.

Dockhand, at `https://docker.dev.test`, manages your containers and stacks.

## Telemetry

local-env sends anonymous usage and errors to its maintainer: the commands you
run, how long they take, and what fails, with a random id. It never sends a
name, a path, a secret, or the arguments of a command.

To turn it off, use the dashboard's **Settings** page, or:

```sh
local-env config set telemetry false
```

`LOCAL_ENV_DISABLE_TELEMETRY=1` or `DO_NOT_TRACK=1` in your shell turns it off
too. Nothing is sent when `CI` is set.

local-env also keeps a log of what it does on your Mac, in
`~/.local-env/volumes/telemetry/otlp/`, for 14 days, whether telemetry is on or
off. Your company can get it in its own tools: with OpenTelemetry variables on
your Mac (`OTEL_EXPORTER_OTLP_ENDPOINT`), every command goes to its endpoint,
whatever this setting says, and nothing goes to local-env's maintainer.
`local-env doctor` says when it does.

> [!TIP]
> The
> [public dashboard](https://us.posthog.com/shared/ZghVbqyy0krNxOnT7Lo7QBU90bkiYA)
> shows everything the maintainer receives, live.
> [Telemetry](https://github.com/cgaube/local-env/blob/main/architecture/telemetry.md)
> lists every event.

## Sources

```sh
local-env sources list                # your sources, what they hold, their logins
local-env sources sync                # pull them, and apply the changes of their templates
local-env sources remove <source>
local-env sources links               # the stacks you deployed, and the template of each
```

`sources sync` is what you run after your team changes a template. `update` does
it too, with everything else.

## Every command

| Command                            | What it does                                            |
| ---------------------------------- | ------------------------------------------------------- |
| `setup`                            | Set up the domain, the certificate and the DNS          |
| `start` / `stop` / `status`        | Start, stop or show the services of local-env           |
| `update`                           | Update local-env, its services, the sources and stacks  |
| `sources add <repo>`               | Add a source: a git URL or a git repo on your Mac       |
| `sources list` / `remove`          | Show or remove your sources                             |
| `sources sync [source]`            | Pull the sources and apply the changes of templates     |
| `sources links`                    | Show the deployed stacks and their templates            |
| `login` / `logout [login]`         | Fix the logins that do not work, or log out of one      |
| `deploy [template]`                | Deploy a template of your sources in Docker             |
| `install [profile]`                | Install your profile and the tools you picked           |
| `skills update`                    | Install the skills of your tools and update your skills |
| `vars` (`list`, `set`, `unset`)    | Show or set the variables of your tools                 |
| `proxy routes`                     | Show the hosts that the proxy serves                    |
| `config get` / `set <key> <value>` | Read or change a setting, and apply it                  |
| `doctor`                           | Check everything, and tell what to do                   |
| `reset`                            | Remove everything that local-env created                |

`local-env <command> --help` gives the options of each command.
