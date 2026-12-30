# MCP servers

Your sources can offer MCP servers for your AI agents: Claude Code, Codex,
Cursor and more. local-env writes them into the config file of every agent on
your computer, and keeps them current.

## Pick servers, then install

Servers work like the tools and the skills: you pick them, then you install
them.

1. Open the **MCP servers** page of the dashboard. It lists the servers of your
   sources.
2. Search by name, or filter by source, type or status. To see where a server
   points, and which agents have it, click its name.
3. Turn on the switch of each server that you want.
4. Click the **Install** button, at the bottom of the sidebar.

When only MCP servers wait, the **Install** button runs `local-env mcp update`
in the terminal of the dashboard: no playbook and no password. To remove a
server, turn off its switch, then click the **Install** button.

The **Update MCP servers** button, at the top of the page, runs the same
command: use it to write the servers again without waiting for a change.

Your profile can install servers too. Their switch is on, and you cannot turn it
off.

## Choose your agents

Click **Configure agents** at the top of the page. Each agent that local-env
finds on your computer has a switch, on by default, because each has its own
config file. Turn one off, then **Save**: local-env removes its servers from
that agent at once. Turn it on, then **Save**, then click the **Install** button
to write them. This only affects MCP servers: the skills have their own
switches.

Some agents (Pi, Hermes, fx) read their file again only when you reload them.

## Get the servers of your profile from the terminal

```sh
local-env mcp update
```

`local-env install`, `sources sync` and `onboard` do this too, after the tools
(`update` only says which servers wait). local-env writes each server into every
agent that it finds. It keeps the other settings and servers of the file.

- **No agent yet?** The output says how many servers wait. Install an agent,
  open it once if it does not show up, then run `local-env mcp update` again.
- **A server asks you to sign in?** Open your agent and sign in to it once.
  local-env cannot do that for you.
- **A server of yours has the same name?** local-env does not replace it, and
  `local-env doctor` says so. Rename or remove yours, then run the command
  again.
- **Tokens.** If a server needs a token, local-env reads it from your company's
  vault with your login, and writes it into the agent's file, as if you pasted
  it there.

If you edit a server that local-env wrote, the next update writes it again. To
change a server for yourself, add it to your agent under another name.
