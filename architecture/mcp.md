# MCP servers

## What it does

A source lists MCP servers in its manifest: the catalog. A profile names the
servers it installs, and the employee picks others. local-env writes each one
into the config file of every AI agent on the Mac, and keeps them current with
`local-env mcp update`. The guides give the details:
[MCP servers](../docs/1-user-guide/7-mcp-servers.md) for the user and
[Offer MCP servers](../docs/2-write-a-source/10-mcp-servers.md) for the author.

- The servers are global (user scope): the agent's own file, such as
  `~/.claude.json` or `~/.cursor/mcp.json`.
- `install`, `sources sync`, `sources add`, `sources remove` and `onboard` end
  with the same step, after the playbook, like skills. When it fails, the step
  warns and the command goes on.
- `update` writes nothing. It says which servers wait, from the definitions and
  hashes on disk, without the vault: a rotated secret is not seen.
- local-env never changes an entry that it did not write.

## How it works

```mermaid
flowchart TD
  A[Take the MCP lock] --> B[Read the manifests, the servers of your profile and your picks]
  B --> C{Agent found on the Mac?}
  C -- no --> W[Say how many servers wait]
  C -- yes --> D[Read the secrets of the wanted servers from the vault]
  D --> E[Read the file of each agent: a hash of each entry]
  E --> F{For each wanted server and agent}
  F -- "no entry" --> I[Install it]
  F -- "ours, the source changed it" --> U[Write it again]
  F -- "ours, edited by hand" --> R[Write it again: the edit is lost]
  F -- "not ours, same entry" --> A2[Adopt it, write nothing]
  F -- "not ours, another entry" --> K[Leave it: a warning and doctor]
  F -- "ours, nothing wants it, or the agent is off" --> X[Remove it]
```

`plan.ts` decides what to do, with no I/O. `update.ts` reads the files and the
vault, runs the plan and calls the library. `library.ts` is the only module that
imports [add-mcp](https://github.com/neon-solutions/add-mcp), which knows the
file of each agent and its format (JSON, TOML, YAML).

## Rules

- `apps/cli/src/mcp/library.ts` is the only module that imports `add-mcp`. Every
  call is global and never prompts.
- Never touch an entry that local-env did not write. `installed.json` records,
  for each server and agent, a hash of the entry it wrote.
- `plan.ts` is pure: it does no I/O. Put the decisions there.
- A server with the same name as one of the employee, with another definition,
  is never replaced.
- The MCP page (`apps/web/src/features/mcp/`) only reads the `mcp` topic and
  calls two actions of the dashboard agent (`mcp/actions.ts`): `pick` writes
  `picked.json`, and `agent` writes `agents.json`. Neither writes a server in an
  agent's file, but an agent turned off: its entries go at once. The page never
  reads a secret, and the report never holds a value.
- The state of the agents (`agents.json`) is not the one of skills: an agent can
  be on for skills and off for MCP.
- The MCP lock, not the command lock, guards the files: a long `install` must
  not block a click on the MCP page.
- An MCP change writes an `mcp` log record that only the company's endpoint gets
  (`shared` is false). The server's name and source are private attributes.
- Tests run the real library on a temporary `HOME`
  (`apps/cli/tests/support/mcp.ts`), in the child process: Bun's `os.homedir()`
  reads `HOME` only at start.

## Why

- **add-mcp, not our own writers.** Every agent has its own file and format. The
  library has a typed API, keeps the other keys of the file, and gets new agents
  often. A caret range lets a new agent in, `bun.lock` fixes what ships, and the
  e2e tests catch a change in how it writes.
- **The manifest holds the definition.** There is nothing to fetch: no clone, no
  digest of a folder. The entry on disk is compared by hash with the entry that
  add-mcp would write for the new definition.
- **Same model as skills.** Manifest = catalog, profile = installs, the employee
  picks the rest. A bare name is of the profile's own source, `<source>/<name>`
  of another. A profile that names an unknown server warns.
- **The secret value goes into the agent's file.** That is how people set up MCP
  servers today. `${secret:NAME}` in a definition names a secret of the server's
  own source, read from the company vault with the employee's session (as for
  roles and Docker stacks). The dashboard never sets a secret. A server whose
  secret can't be read is skipped, the others go on. Writing an env reference
  (`bearerTokenEnv`) instead is not done: few agents support it.
- **A hash, not the entry, in `installed.json`.** The entry holds the secret.
- **Every agent has a switch.** Skills have a shared folder that most agents
  read, so most need no switch. MCP has no shared file: each agent has its own,
  so each one can be turned off, and an off agent loses our entries.
- **A same-name entry of the employee is left alone.** The name is how the
  employee calls the server in the agent: a silent replace changes it. An
  identical entry is adopted at once: nothing changes for them.
- **Two sources with the same name: the first wins.** The name is the key in the
  agent's file. A prefix would change what the employee sees.
- **Edits by hand are lost.** A managed entry belongs to its manifest, like a
  managed skill belongs to its repository. The output names each reset.
- **A page of its own, with its own agent switches.** The two switches mean
  different things: skills link a shared folder, MCP edits a file that the
  employee owns. A shared Agents page stays possible: both sheets use one form
  (`features/agents/agents-form`).
- **A pick and a switch on write nothing; a switch off removes at once.**
  Writing needs the secrets, which may need a login that the dashboard agent
  cannot ask for, so **Install** does it (`mcp update` when only MCP servers
  wait). Removing needs nothing, so it is not made to wait.
- **An agent that is installed later gets the servers at the next run.** An
  empty folder of the agent is enough for add-mcp to find it. Before any agent
  exists the step says how many servers wait.

## Limits

- Global scope only. A project's `.mcp.json` belongs to its repository.
- A remote server that signs in with OAuth is added, but the employee signs in
  from the agent. The manifest's `login: oauth` makes the docs say so.
- The value of a secret is in plain text in the agent's file, as when it is
  pasted by hand. It is also read again at each update, so a rotated secret
  rewrites the entries.
- Some agents (Pi, Hermes, fx) need a reload to see a change.
- local-env does not record a server that the employee adds with `add-mcp`
  itself, and does not change it.
- The Install button runs the whole install when skills and MCP servers wait
  together: there is no command for both steps alone.
- An agent that is on, with servers waiting, is counted by the Install button as
  one change, whatever the number of servers.
