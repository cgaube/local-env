# MCP servers

Your sources can offer MCP servers for your AI agents: Claude Code, Codex,
Cursor and more. local-env writes them into the config file of every agent on
your Mac, and keeps them current.

> [!NOTE]
> The MCP page of the dashboard is not ready yet. For now, your profile decides
> which servers you get.

## Get the servers of your profile

```sh
local-env mcp update
```

`local-env install`, `update`, `sources sync` and `onboard` do this too, after
the tools. local-env writes each server into every agent that it finds. It keeps
the other settings and servers of the file.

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
