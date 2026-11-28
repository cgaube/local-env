# Command lock

## What it does

Only one command that changes local-env runs at a time. These commands take the
lock: `setup`, `start`, `stop`, `update`, `config set`, `sources add`, `remove`,
`sync`, `links` and `bootstrap`, `login`, `logout`, `install`, `deploy`,
`vars set` and `unset`, `reset` and `onboard`.

When another command holds the lock, the next one stops at once, before it
changes anything, and says which command runs:

```text
local-env install is running (pid 4242): wait for it to end, then try again
```

The commands that only read (`status`, `doctor`, `config get`, `sources list`,
`vars list`, `proxy routes`) take no lock. They run beside the others.

A run from the dashboard is a command like the others: the dashboard agent runs
`local-env install`, `update` or `deploy`, and the command takes the lock.

## How it works

```mermaid
flowchart TD
  pre["main.ts preAction"] --> locked{"changesState?"}
  locked -- no --> run["run the command"]
  locked -- yes --> inherited{"LOCAL_ENV_COMMAND_LOCK_HELD set?"}
  inherited -- yes --> run
  inherited -- no --> take["mkdir ~/.local-env/command.lock"]
  take -- created --> owner["write command.lock.json<br/>(command, pid, start)"]
  owner --> run
  take -- exists, refreshed < 10 s ago --> stop["error: local-env &lt;command&gt; is running"]
  take -- exists, older --> takeover["take it over<br/>(the command was killed)"] --> owner
  run --> release["endCommand: remove both"]
```

```mermaid
sequenceDiagram
  participant old as local-env update (old)
  participant brew as Homebrew
  participant new as local-env update (new)
  old->>old: take the lock
  old->>brew: brew upgrade local-env
  old->>new: run, with LOCAL_ENV_COMMAND_LOCK_HELD=1
  Note over new: takes no lock, removes the variable,<br/>so the agent it starts takes its own
  new-->>old: exit code
  old->>old: release the lock
```

- `apps/cli/src/core/command-lock.ts` takes and releases the lock with
  `proper-lockfile`, as the telemetry flush does. The lock is a folder,
  `command.lock` in the home folder: `mkdir` is atomic, so two commands never
  both get it. `proper-lockfile` refreshes its date every 5 seconds while the
  command runs.
- `command.lock.json`, beside it, says which command holds it, for the message
  of the next one. It cannot go inside the folder: `proper-lockfile` releases
  the lock with `rmdir`, which fails on a folder that is not empty.
- Each command says whether it takes it: `changesState` in its info
  (`new LocalEnvCommand('install', { changesState: true })`,
  `apps/cli/src/utils/command.ts`). It is required, so a new command cannot
  forget it. `apps/cli/src/main.ts` takes the lock in the `preAction` hook, once
  the frame is open, and releases it in `endCommand`, once `parseAsync()`
  resolves or rejects. On a signal, the process exits: `proper-lockfile` removes
  the folder on exit, and `command-lock.ts` removes the JSON file.
- `update` hands over to the new version (`apps/cli/src/core/self-update.ts`)
  with `LOCAL_ENV_COMMAND_LOCK_HELD=1`. The old process keeps the lock, and
  refreshes it, while it waits for the new one.
- `reset` removes everything in the home folder except the lock that it holds.

## Why

- **One lock for the whole command, not one for each file.** A command reads the
  state files (`template-links.json`, `tools/installed.json`, `logins.json`) at
  its start and writes them minutes later. A lock for each write would not stop
  the second command from writing over the first one. Two commands at once would
  also run two playbooks, with two sudo prompts, and deploy the same stack
  twice.
- **Stop at once, do not wait.** A command that waits shows nothing, in the
  terminal or in the dashboard. The user cannot tell a wait from a hang. The
  message names the command that runs, so the user knows what to wait for.
- **A folder that goes stale, not a PID file.** A PID can be used again by
  another process after a crash. `proper-lockfile` takes over a lock that was
  not refreshed for 10 seconds, so a command that was killed (SIGKILL, a crash)
  blocks the next one for 10 seconds at most.
- **The home folder.** Each home folder has its own state, so each has its own
  lock: a checkout (`LOCAL_ENV_HOME=.`) and the tests do not block the installed
  local-env.
- **Taken after `prepareHome`.** The shipped files are written before each
  command, also before the read-only ones. That write is idempotent, and a lock
  there would make every command wait on the others.

## Limits

- The dashboard does not take the lock when it writes `picked.json`,
  `profile.json` or `variables.json`. Its container reaches the home folder
  through a bind mount, where the dates of the lock folder are not reliable.
- `sources links` takes the lock also when it only lists the links.
- `update --dry-run` and `sources sync --dry-run` take the lock, though they
  change nothing.
- A Mac that sleeps for more than 10 seconds during a command lets the next
  command take over its lock. The first command goes on, and its end does not
  remove the new command's lock.
