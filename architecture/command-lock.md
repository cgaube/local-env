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
`vars list`, `proxy routes`) take no lock. They run beside the others. So do
`proxy add` and `proxy remove`: scripts call them each time a dev server starts,
and a long `install` must not make a server wait. Their file has its own short
lock ([Host routes](host-routes.md)).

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

`apps/cli/src/core/command-lock.ts` takes the lock with `proper-lockfile`: a
folder, `command.lock`, in the home folder. `command.lock.json` beside it names
the command that holds it. Each command says in its info if it changes local-env
(`changesState`, required), and `apps/cli/src/main.ts` takes and releases the
lock around it.

`update` hands the lock to the new version of local-env, with
`LOCAL_ENV_COMMAND_LOCK_HELD=1`: the new process takes none, and removes the
variable so that the agent it starts takes its own.

## Rules

- Each command says if it changes local-env (`changesState`, required). A test
  checks it.
- `update` hands its lock to the new version (`LOCAL_ENV_COMMAND_LOCK_HELD`).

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
