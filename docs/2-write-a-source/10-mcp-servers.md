# Offer MCP servers

Your team can give each employee the same MCP servers in their AI agents: your
docs, your issue tracker, your internal tools. Two files decide what each
computer gets:

- The manifest of your source lists the servers. They are the catalog of the MCP
  page of the dashboard.
- The `local-env.yml` of a profile names the servers that it installs.
  `local-env install` writes them into the agents of the computer.

```yaml
# local-env.yml, at the root of the source
name: acme
mcpServers:
  - name: docs
    url: https://docs.acme.com/mcp
    description: Search the Acme docs
  - name: github
    url: https://api.githubcopilot.com/mcp/
    headers:
      Authorization: Bearer ${secret:GITHUB_TOKEN}
  - name: files
    command: npx
    args: [-y, '@acme/files-mcp@1.2.0']
    env: { ROOT: /tmp }
```

```yaml
# ansible/profiles/roles/frontend/local-env.yml
label: Frontend
mcpServers:
  - docs # a server that the manifest of this source lists
  - shared/github # a server that the manifest of the source shared lists
```

## The servers

An entry of `mcpServers` in the manifest is a remote server or a local one:

- A **remote** server has a `url`. `type` is `http` (the default) or `sse`.
  `headers` is optional.
- A **local** server has a `command`, and optional `args` and `env`. The command
  runs on the employee's computer: install what it needs (`npx`, `uvx`,
  `docker`) with a tool of the profile. Pin a version in `args`, as in the
  example.
- `name` is how the agents show the server: lowercase letters, digits, dashes
  and underscores. Two servers of one manifest cannot share a name.
- `description` is optional text for the MCP page. `login: oauth` says that the
  agent asks the employee to sign in to the server: the page tells them to sign
  in from their agent. local-env cannot do that step.

local-env writes the server into the config file of each agent that it finds on
the computer (Claude Code, Cursor, Codex and the others that
[add-mcp](https://github.com/neon-solutions/add-mcp) knows).

The MCP page of the dashboard lists every server of your manifest. An employee
picks the servers that their profile does not give, and turns each of their
agents on or off. A server whose secret can't be read, or whose name an entry of
the employee already has, shows why on the page and on the Overview.

## Secrets

Write `${secret:NAME}` in a `url`, `command`, `args`, `headers` or `env` value.
`NAME` is a secret that the `secrets` of the **same** manifest declare, read
from your vault with the login of the employee (see [Secrets](5-secrets.md)).

> [!WARNING]
> local-env writes the value of the secret into the agent's config file, in
> plain text, as when an employee pastes a token there by hand. Give each
> employee a token of their own, with the smallest rights. A secret that changes
> is written again at the next update.

When local-env can't read a secret, it does not install that server and says
why. The other servers go on.

## The servers of a profile

`mcpServers` in the `local-env.yml` of a profile names the servers that it
installs. A name is a server of the manifest of the same source.
`<source>/<name>` is a server of another source, by its manifest `name`, as for
skills. Only profiles install servers.

- An employee gets the servers of their profile, and of the profiles that it
  includes. Put the servers of every computer in a base profile that the others
  include.
- `local-env install` writes them after the playbook, so an agent that the
  profile installs gets them in the same run. `update`, `sources sync`,
  `onboard` and `local-env mcp update` write them too.
- When no agent is on the computer yet, the output says how many servers wait.
  They are written at the next run, once an agent exists.
- When the employee already has a server with the same name, local-env leaves it
  if its definition is different, and warns (`local-env doctor` reports it). An
  identical entry is taken over with no change.
- When you change a server in the manifest, each computer gets the change at its
  next update. An entry that the employee edited by hand is written again.
- When you take a server out of a profile, the next update removes it from the
  agents, unless the employee picked it.
- When two sources offer the same name, only the first one is installed. Rename
  one.

## Change a server

- **Change it:** edit the entry in the manifest. Each computer gets the change
  at its next update.
- **Rename it:** a new name is a new server. Change the name in the profiles
  too. The computers write the new one and remove the old one.
- **Stop offering it:** remove it from the manifest **and** from the profiles
  that name it. A profile that still names a server that the manifest does not
  list leaves the computer as it is, and the Overview of the dashboard warns.
- **Pin versions.** A local server runs on each computer, so pin its package
  version in `args`, as in the example. A change of version is then a change of
  the manifest that you review.

## Check your work

1. Run `local-env sources sync`. A manifest with an invalid server is refused,
   with the entry and the reason (a name that is not lowercase, a server with
   both a `url` and a `command`, a name listed twice).
2. Open the **MCP** page of the dashboard. Every server of the manifest is
   there, with its type and its status.
3. Pick one, click the **Install** button, and look at the config file of an
   agent (for Claude Code, the `mcpServers` of `~/.claude.json`).
4. Run `local-env doctor`. It reports a server that could not be written.

The editor checks the manifest as you type, with the JSON schema that the first
line of the file points to (see [The manifest](1-source-repo.md#the-manifest)).
