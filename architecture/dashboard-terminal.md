# Dashboard terminal

Status: done. `local-env install`, `update`, `deploy` and `apps update`, started
from the dashboard and shown in a terminal in the page.

## What it does

- **Install** is at the bottom of the sidebar, on every page, there at any time:
  also when nothing waits, to run the install again. It runs the install at once
  in the terminal, or `skills update` when only skills wait, or `mcp update`
  when only MCP servers wait (both: the install, which runs both steps)
  ([Tools and profiles](tools-and-profiles.md)).
- **Update** is a button between **Install** and the version, at the bottom of
  the sidebar (`features/layout/nav-update/`), on every page: update is for the
  whole of local-env, not for one page. It brings everything up to date (the
  sources, the core services, what they install, local-env itself), without
  naming each kind, so a new section needs no change to its text. It is useful
  at any time, and runs at once. When a new release is out, it is highlighted
  ("local-env … is out"), and it opens a dialog first: the new version, the
  command, and an **Update** button. The menu of the version gives the running
  and the latest version, and **Check for updates**. The Skills page's own
  button is **Update skills**.
- The command menu runs both from any page: `⌘K` (or `Ctrl+K`), or the terminal
  button with `⌘K` on it, beside the theme switcher in the header
  (`features/command-menu/command-menu/`). It has **Install tools** and **Update
  local-env**, and the pages. It runs the install at once, without the install
  dialog: the user picked the command. It disables a command the agent can't
  run, or an install with a missing variable, and gives the reason. In the
  terminal, `Ctrl+K` stays the shell's.
- The Apps page's **Deploy** button, on each app, runs
  `local-env deploy <template>`, and its **Update apps** button runs
  `local-env apps update` ([Docker catalog](docker-catalog.md)). The command
  menu has **Update apps** too.
- Each of these opens a terminal in a side sheet and runs the command on the
  Mac. Above the terminal, the sheet shows the command, to copy and run in a
  terminal instead.
- When a run ends, a toast says so, on any page and with the sheet closed: green
  when it worked, red with the exit code when it failed. Its **Show** button
  opens the terminal (`features/terminal/run-toast/`), unless the terminal is
  open already.
- The terminal is a real terminal. The user types in it to answer the questions
  of the command: a select, a confirmation, the sudo password.
- The sheet stays open when the user goes to another page. Closing the sheet
  does not stop the command. Opening it again shows the command from its start.
- Escape closes the sheet once the command ended. While it runs, Escape goes to
  the command, which can use it to cancel a question, and the sheet stays open.
- During `update`, the dashboard restarts. The terminal shows **Reconnecting**,
  then shows the command again and goes on.
- One command runs at a time. During its run, the **Install** and **Update**
  buttons say "Running…" and open the terminal.
- The **dashboard agent** runs the commands. It is a process on the Mac.
  `local-env start` starts it, and `local-env stop` and `local-env reset` stop
  it. `local-env status` and `local-env doctor` say whether it runs.
- Without the agent, every page shows "The dashboard agent is not running."
  (`features/error-page/agent-not-running/`) in place of its content, inside the
  shell: the sidebar and header stay. It gives `local-env start`, and the page
  comes back when the agent does. The page waits for the server's first word on
  the agent, so it never flashes while the dashboard loads.
- After a restart of the Mac, nothing of local-env runs until `local-env start`.
  The core services do not restart by themselves (`restart: 'no'` in
  `compose.yaml`).

## How it works

```mermaid
flowchart LR
  browser["the page<br/>features/terminal/ (xterm.js)"]
  nginx["nginx-proxy"]
  dashboard["dashboard<br/>services/dashboard/server.ts"]
  agent["dashboard agent, on the Mac<br/>apps/cli/src/agent/server.ts"]
  pty["pty<br/>local-env install | update | deploy"]
  files["volumes/agent/<br/>agent.json, token, agent.log"]

  watched["volumes/tools/, volumes/sources/"]

  browser -- "wss /api/terminal" --> nginx --> dashboard
  dashboard -- "ws://host.docker.internal:17081/terminal<br/>+ token" --> agent
  dashboard -- "GET /events (SSE, kept open)<br/>+ token" --> agent
  agent -- "Bun.Terminal" --> pty
  agent -- writes --> files
  agent -- "fs.watch" --> watched
  files -- "token (mounted read-only)" --> dashboard
```

The dashboard server pipes the browser's WebSocket to the agent. The agent runs
the command in a pty (`Bun.Terminal`) and streams the output back. It also
streams the changes of `volumes/` and the start and end of each run on
`GET /events`. The messages are in `services/dashboard/agent-protocol.ts`.

## Rules

- The agent listens on `127.0.0.1:17081` only (`LOCAL_ENV_AGENT_PORT`; tests
  give `0`). It wants the token in `volumes/agent/token`, which only the
  dashboard mounts.
- The agent exits by itself (it does not use `exit()`): the run ends, then it
  replaces itself on an `update`.
- The agent streams file changes because on some engines (Lima) the Mac's file
  events never reach the container.
- The dashboard accepts a POST to the agent only from its own pages (the
  `Origin` header).
- The messages are in `services/dashboard/agent-protocol.ts`.
- A page never works half without the agent: the gate is one place
  (`features/layout/page-outlet/`), not a check in each page. It acts only on
  `agent.available === false`, never on `null` (not loaded yet).

## Why

- **The whole page, not disabled buttons.** The agent is not an extra:
  `local-env start` always starts it, and the Skills, MCP and Routes pages read
  their data from it, besides the commands it runs. With it down, local-env is
  broken, so the dashboard says so once and loudly. The shell stays, so the
  theme, the version and the way to the other pages are still there.

- **A process on the Mac, not the dashboard.** The dashboard runs in a
  container. The commands need the Mac, the user, Homebrew, Ansible and
  sometimes sudo. Docker Desktop, code-server and ttyd work the same way: a
  process on the host owns a pty, and the page shows it with xterm.js.
- **A pty, not a new UI for the commands.** In a pty, the CLI sees a terminal.
  Its questions, its spinners and the sudo password work as they do in a
  terminal. The dashboard needs no copy of the prompts of `install` and
  `update`.
- **Six commands only.** The agent runs `install`, `update`, `deploy`,
  `apps update`, `skills update` or `mcp update`, never a command that the page
  sends. `apps`, `skills` and `mcp` take only `update`. `deploy` takes one
  argument, a template id that `runArguments`
  (`services/dashboard/agent-protocol.ts`) checks against `<source>/<folder>`,
  and the agent adds `--yes` (the Deploy button was the question). A page that
  gets the socket cannot run a shell.
- **A token and an Origin check.** Browsers do not apply CORS to WebSockets, so
  any web site could open a socket to the dashboard: the dashboard checks the
  `Origin`. Any container can reach `host.docker.internal`, so the agent wants
  the token. The token is in a file that only the user and the dashboard can
  read. It changes each time the agent starts.
- **`local-env start` starts the agent, not launchd.** A LaunchAgent restarts
  the agent after a crash and a reboot, but it is one more file on the Mac. It
  stays after `brew uninstall`, and it starts a binary that is gone. A Homebrew
  service needs changes to the tap and does not work for a checkout. With the
  core services set to `restart: 'no'`, the agent and the services always run
  together: `local-env start` starts both.
- **The run lives in the agent, not in the socket.** `update` restarts the
  dashboard and nginx. A run that ends with its socket would stop the update
  halfway. The replay also lets a reload or a second tab show the run.
- **The agent watches the files, not the dashboard.** The dashboard's own
  watches see only the writes made in its container: on some Docker engines
  (Lima's virtiofs), the file events of the Mac never reach a bind mount. So the
  end of a `local-env install` (`installed.json`) or a `git pull` of a source
  went unseen. The agent runs on the Mac, where `fs.watch` works, and pushes the
  change: no timer compares files, and the run's start and end come the same
  way, without asking the agent's status on a timer.
- **A dark terminal in both themes.** The CLI's colors are made for a dark
  terminal.

## Limits

- One command runs at a time, from the dashboard. The agent does not know about
  a `local-env install` that runs in a terminal at the same time.
- Without the agent, the dashboard does not see the files that the Mac changes
  on those engines, until a page loads again.
- Nothing restarts a core service or the agent after a crash. `local-env status`
  and `local-env doctor` show it, and `local-env start` brings them back.
- The page does not keep the output after the agent stops: `local-env stop` ends
  a run.
- Only the last 1 MB of a run's output is replayed.
- `install <profile>` and the options (`--yes`, `--dry-run`) do not run from the
  dashboard. The profile comes from the Profiles page.
