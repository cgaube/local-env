# Everyday use

## Start and stop

```sh
local-env start     # after a restart of your computer
local-env stop
local-env status
```

local-env does not start with your computer: run `local-env start` when you need
it. `start` also renews the certificate when it expires soon, and starts the
dashboard agent, which lets the dashboard install your tools.

## Keep it up to date

```sh
local-env update
```

`update` updates local-env itself (with Homebrew), its services and your
sources. Then it lists what changed in your sources, and the command for each:

| What changed                                  | Command                       |
| --------------------------------------------- | ----------------------------- |
| Apps that you deployed                        | `local-env apps update`       |
| Tools of your profile and the ones you picked | `local-env install`           |
| [Skills](6-skills.md)                         | `local-env skills update`     |
| [MCP servers](7-mcp-servers.md)               | `local-env mcp update`        |
| A bootstrap that you ran                      | `local-env sources bootstrap` |

It applies none of them: run the ones that you want. `local-env sources sync`
pulls your sources and applies apps, skills and MCP servers in one step.
`local-env update --dry-run` pulls the sources and lists what changed, without
touching the services.

The images of your containers update on their own: Dockhand checks them on
weekdays at 10:00 and 14:00.

local-env tells you when a new version is out, at most once a day.

## The dashboard

`https://local-env.dev.test` shows:

- **Overview**: the services of local-env, your sources and what each one holds,
  and your logins.
- **Profiles**: the sets of tools for each job. Pick yours there.
- **Tools**: every tool of your sources. Pick the ones you want, set their
  variables, and install them.
- **Apps**: the Docker apps of your sources, to deploy (see
  [Deploy apps](3-apps.md)), and every route of the proxy, with a link to each
  app.
- **Skills**: the AI agent skills of your sources, to install for every agent on
  your computer (see [AI skills](6-skills.md)).
- **MCP servers**: the MCP servers of your sources, to write into the config of
  every agent on your computer (see [MCP servers](7-mcp-servers.md)).

Press `⌘K` (or click the terminal button beside the theme switcher) to run
`local-env install` or `local-env update` from any page, or to go to a page.

Dockhand, at `https://docker.dev.test`, manages your containers and stacks.

## Sources

```sh
local-env sources list                # your sources, what they hold, their logins
local-env sources sync                # pull them, and apply the changes of their apps
local-env sources remove <source>
local-env sources links               # the apps you deployed, and their source
```

`sources sync` is what you run to get all your team's changes. `apps update`
applies only the changes of apps, from the sources as they are.

## Every command

| Command                            | What it does                                            |
| ---------------------------------- | ------------------------------------------------------- |
| `setup`                            | Set up the domain, the certificate and the DNS          |
| `start` / `stop` / `status`        | Start, stop or show the services of local-env           |
| `update`                           | Update local-env, its services and the sources          |
| `apps update`                      | Apply the changes of the apps you deployed              |
| `sources add <repo>`               | Add a source: a git URL or a git repo on your computer  |
| `sources list` / `remove`          | Show or remove your sources                             |
| `sources sync [source]`            | Pull the sources and apply the changes of apps          |
| `sources links`                    | Show the deployed apps and their sources                |
| `login` / `logout [login]`         | Fix the logins that do not work, or log out of one      |
| `deploy [app]`                     | Deploy an app of your sources in Docker                 |
| `install [profile]`                | Install your profile and the tools you picked           |
| `skills update`                    | Install the skills of your tools and update your skills |
| `mcp update`                       | Write the MCP servers of your tools into your agents    |
| `vars` (`list`, `set`, `unset`)    | Show or set the variables of your tools                 |
| `proxy routes`                     | Show the hosts that the proxy serves                    |
| `config get` / `set <key> <value>` | Read or change a setting, and apply it                  |
| `doctor`                           | Check everything, and tell what to do                   |
| `reset`                            | Remove everything that local-env created                |

`local-env <command> --help` gives the options of each command.
