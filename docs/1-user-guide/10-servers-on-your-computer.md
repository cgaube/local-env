# Servers on your computer

Many teams run their dev server straight on the computer (`rails s`,
`npm run dev`), because it starts faster than Docker. local-env gives such a
server a name with the same HTTPS as your containers: `https://myapp.dev.test`
reaches the server on `127.0.0.1:3000`.

The script that starts your server tells local-env its port. The route ends when
the server ends.

## Add a route

```sh
local-env proxy add myapp 3000
```

- `myapp` is the name: `myapp.dev.test`, with the domain of your setup. A name
  with a dot (`api.shop.test`) is used as it is.
- `3000` is the port the server listens on. local-env finds the process that
  listens on it, and removes the route when that process ends.
- `--quiet` prints nothing when it works. Without it, the command prints the
  address. Errors are always printed.

A server that is still starting is fine: `proxy add` waits for it to listen, for
as long as the script that ran it is alive, and up to 10 minutes. After 2
seconds it prints `Waiting for a server on port 3000…` (not with `--quiet`), so
a wrong port does not look like a hang; press Ctrl-C to stop it. If the script
ends first, the command fails, because the server will not come.

The server must listen on `127.0.0.1` (or on every address), not only on `::1`:
`proxy add` fails when it finds only `::1` (see
[Troubleshooting](#a-502-on-a-new-route)).

A container can't reach a server on your computer through its `.dev.test` name.
From a container, use `http://host.docker.internal:3000` (with your server's
port).

It needs neither Docker nor the dashboard: the route works as soon as the proxy
runs, and `local-env start` brings it back after a restart. With
`local-env start` running, the dashboard agent removes the routes of processes
that ended, about a second after the process stops.

`local-env proxy routes` lists these routes with the containers', and the folder
each one was added from. So does the **Routes** page of the dashboard, which
also has an **Add a route** button that shows how to add a container or a server
of your computer. It lists the servers of your computer while `local-env start`
runs.

## One name, one server

A name belongs to one server at a time. If another running server uses it,
`proxy add` fails and says which one (its process, folder and port):

```text
✗ myapp.dev.test is used by process 4121 (port 3000, from ~/work/myapp, started Tue Dec 16 09:12:03 2026). Stop that server, or run `local-env proxy remove myapp.dev.test`.
```

Nothing moves silently. Stop the other server, or take the name over with
`local-env proxy remove myapp`, then add it again. `proxy remove` does nothing,
and does not fail, when there is no such route. A route whose process ended
never blocks a name. The same process can add its name again with a new port.

A server that starts again while the old one is still stopping can get this
error. Start it once more when the old one is gone.

## Examples

local-env does not know your language: a small piece in your project calls the
command once the port is known.

### A shell script

Run `proxy add` in the background, and the server in the foreground, so you keep
its output and Ctrl-C. `proxy add` waits for the server to listen, adds the
route, and ends. `exec` replaces the shell with the server, so the route ends
with the server:

```sh
#!/bin/sh
PORT="${PORT:-3000}"
local-env proxy add myapp "$PORT" --quiet &
exec npm run dev -- --host 127.0.0.1 --port "$PORT"
```

### Vite

Vite picks another port when its first one is taken, so register the port it
really got. Save this as `local-env.ts` next to `vite.config.ts`:

```ts
import { spawnSync } from 'node:child_process'
import type { Plugin } from 'vite'

// https://myapp.dev.test -> the dev server, for as long as it runs
export const localEnv = (host: string): Plugin => ({
  name: 'local-env',
  config: () => ({
    // 127.0.0.1: the proxy can't reach a server that listens only on ::1
    server: { host: '127.0.0.1', allowedHosts: [host] },
  }),
  configureServer(server) {
    server.httpServer?.once('listening', () => {
      const address = server.httpServer?.address()
      if (!address || typeof address === 'string') return
      const result = spawnSync(
        'local-env',
        ['proxy', 'add', host, String(address.port), '--quiet'],
        { encoding: 'utf8' },
      )
      // A clash must not stop the server: it still runs on localhost
      if (result.status === 0) console.log(`  ➜  https://${host}`)
      else
        console.warn(
          `  ➜  no route for ${host}: ${result.stdout}${result.stderr}`,
        )
    })
  },
})
```

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import { localEnv } from './local-env'

export default defineConfig({ plugins: [localEnv('myapp.dev.test')] })
```

`allowedHosts` lets Vite answer the new name: without it, Vite replies "Blocked
request". If hot reload does not reconnect through the proxy, set
`server.hmr.clientPort` to `443` (`server.ws.clientPort` in Vite 8).

### Rails

Puma runs a hook once the server is up. In `config/puma.rb`:

```ruby
on_booted do
  port = ENV.fetch('PORT', 3000)
  ok = system('local-env', 'proxy', 'add', 'myapp', port.to_s, '--quiet')
  warn 'local-env: no route for myapp' unless ok
end
```

Not an initializer: initializers also run for `rails console`, rake tasks and
tests, which serve nothing. Rails refuses an unknown host, so allow the name in
`config/environments/development.rb`:

```ruby
config.hosts << 'myapp.dev.test'
```

Start the server with `bin/rails server -b 127.0.0.1`.

## A 502 on a new route

The route exists, but the proxy can't reach the server:

- **The server listens only on IPv6** (`::1`). Node's `localhost` does this on
  some computers. Start it on `127.0.0.1` (`--host 127.0.0.1` for Vite and most
  dev servers, `-b 127.0.0.1` for Rails).
- **The server is not up yet, or already stopped.** Wait for it, or start it. If
  it ended and the route stays, `local-env start` brings back the dashboard
  agent, which removes it. `local-env proxy remove <name>` does it at once.
