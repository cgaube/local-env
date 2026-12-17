# How local-env works

One page for each feature of local-env. Each page tells what the feature does,
how it works, and why it works that way. The "Why" and "Limits" sections are the
reason these pages exist: they hold the decisions that the code cannot show.

> [!NOTE]
> These pages are for the people and the agents that change local-env. They are
> not on the docs site. To use local-env, read the
> [User guide](../docs/1-user-guide/1-install.md). To write a source, read
> [Write a source](../docs/2-write-a-source/1-source-repo.md).

| Feature                                     | What it does                                                                     |
| ------------------------------------------- | -------------------------------------------------------------------------------- |
| [Tools and profiles](tools-and-profiles.md) | Installs the Ansible roles of the sources on the Mac, by profile                 |
| [Docker catalog](docker-catalog.md)         | Deploys the sources' Docker templates from the dashboard                         |
| [Dashboard terminal](dashboard-terminal.md) | Runs `local-env install`, `update` and `deploy` from the dashboard               |
| [Source manifest](source-manifest.md)       | `local-env.yml` at a source's root: its name, label and logins                   |
| [Logins](logins.md)                         | Registries and secret managers that the sources need                             |
| [Source bootstrap](source-bootstrap.md)     | Runs a source's setup roles before its logins                                    |
| [Skills](skills.md)                         | Installs the AI agent skills of the sources, and keeps them current              |
| [MCP servers](mcp.md)                       | Writes the MCP servers of the sources into the AI agents, and keeps them current |
| [Wildcard DNS](wildcard-dns.md)             | Points every name of the domain to the Mac, with dnsmasq                         |
| [Host routes](host-routes.md)               | Routes a name to a server that runs on the Mac, not in Docker                    |
| [Telemetry](telemetry.md)                   | Logs what local-env does; sends the anonymous part to its maintainer             |
| [Command lock](command-lock.md)             | Runs one command that changes local-env at a time                                |

## Write a feature page

Every new feature gets a file in `architecture/`, in the same pull request as
its code. A change to a decision, or to a limit, updates its file.

Use these sections, in this order:

1. **What it does**: a short summary, with links to the user guide and the
   source guide, which hold the details. Do not copy them here.
2. **How it works**: one [Mermaid](https://mermaid.js.org) diagram at most, and
   a few lines for what it cannot show. Name the main files. Do not list files,
   endpoints or steps: the code and its comments give them, and a copy here
   drifts.
3. **Rules**: what must not break when someone changes the feature, as a short
   list. Agents read this first.
4. **Why**: the decisions, and the options that we did not take. Give the reason
   for each. A new reader cannot get this from the code.
5. **Limits**: what the feature does not do, on purpose or not yet.

Name the nodes of the diagram with the real names (the command, the file, the
service), and keep it to one question.

Write in simple English: short sentences, one fact for each sentence, the same
word for the same thing in all the files.
